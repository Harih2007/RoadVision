// RoadVision API Client
// Handles all API calls to the backend with camera-based authentication

// Get API base URL from config
const API_BASE_URL = window.RoadVisionConfig ? window.RoadVisionConfig.API_BASE_URL : 'http://localhost:8000';

// Get current camera ID from localStorage
function getCurrentCameraId() {
  const cameraData = localStorage.getItem('roadvision_camera');
  if (cameraData) {
    try {
      const camera = JSON.parse(cameraData);
      return camera.id || 'CAM-001';
    } catch (e) {
      console.error('Error parsing camera data:', e);
    }
  }
  return 'CAM-001'; // Default camera
}

// Storage key for local reviews/corrections
const LOCAL_REVIEWS_KEY = 'roadvision_reviews';

/**
 * Helper to retrieve local operator reviews/corrections from localStorage.
 */
function getLocalReviews() {
  try {
    const raw = localStorage.getItem(LOCAL_REVIEWS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    console.warn('Failed to read local reviews:', e);
    return {};
  }
}

/**
 * Merge local review/correction states onto a list of detection objects.
 */
function mergeLocalReviews(detections) {
  const reviews = getLocalReviews();
  console.log('[DEBUG] mergeLocalReviews reading stored reviews:', reviews);
  return detections.map(det => {
    if (det.review_status) return {...det, reviewed:true,status:det.review_status};
    const cleanPlate = det.detected_plate ? det.detected_plate.replace(/\s+/g, '').toUpperCase() : '';
    // Check by id, string id, detected_plate, or clean plate
    const review = (det.id && reviews[det.id]) ||
                   (det.id && reviews[String(det.id)]) ||
                   (det.detected_plate && reviews[det.detected_plate]) ||
                   (cleanPlate && reviews[cleanPlate]);

    if (review) {
      console.log(`[DEBUG] Found matching review for ${det.detected_plate} (ID: ${det.id}):`, review.correct_plate);
      return {
        ...det,
        correct_plate: review.correct_plate,
        status: review.status,
        reviewed: true
      };
    }
    return det;
  });
}

// Camera API
const CameraAPI = {
  // Get all cameras
  async getAll() {
    try {
      const response = await fetch(`${API_BASE_URL}/api/cameras`);
      const data = await response.json();
      return data.cameras;
    } catch (e) {
      return [
        { camera_id: 'CAM-001', name: 'Camera 1', location: 'Main Expressway North' },
        { camera_id: 'CAM-002', name: 'Camera 2', location: 'City Center Junction' }
      ];
    }
  },

  // Get camera info
  async get(cameraId) {
    try {
      const response = await fetch(`${API_BASE_URL}/api/cameras/${cameraId}`);
      const data = await response.json();
      return data.camera;
    } catch (e) {
      return { camera_id: cameraId, name: 'Camera 1', location: 'Main Expressway North' };
    }
  },

  // Update camera info
  async update(cameraId, cameraData) {
    try {
      const response = await fetch(`${API_BASE_URL}/api/cameras/${cameraId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cameraData)
      });
      return await response.json();
    } catch (e) {
      return { success: true, camera: cameraData };
    }
  }
};

// Detection API
const DetectionAPI = {
  // Get detections for current camera (merged with local operator corrections)
  async getAll(violationsOnly = false, limit = 100) {
    const cameraId = getCurrentCameraId();
    let rawDetections = [];
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/detections/${cameraId}?violations_only=${violationsOnly}&limit=${limit}`
      );
      if (response.ok) {
        const data = await response.json();
        rawDetections = data.detections || [];
      } else {
        throw new Error("Detection data unavailable");
      }
    } catch (e) {window.dispatchEvent(new Event("rv-unavailable")); throw e;}
    if (violationsOnly) {
      rawDetections = rawDetections.filter(d => d.violation);
    }

    return mergeLocalReviews(rawDetections);
  },

  /**
   * Submit an operator correction/review decision for a detection item.
   *
   * Real Backend Requirement:
   *   Calls PATCH /api/detections/{id}/correct with payload { correct_plate: "...", status: "confirmed"|"rejected" }.
   * Demo Fallback:
   *   Persists correction in localStorage under 'roadvision_reviews' so that review decisions
   *   instantly update the UI across pages even without an active backend.
   */
  async correct(id, correctedPlate, status='confirmed') {
    const res=await fetch(API_BASE_URL+'/api/detections/'+encodeURIComponent(id)+'/correct',{
      method:'PATCH',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({correct_plate:status==='rejected'?null:correctedPlate,status})
    });
    if(!res.ok)throw Error('Could not save review');
    const result=await res.json();
    const reviews=getLocalReviews();
    reviews[String(id)]={correct_plate:status==='rejected'?'REJECTED/UNREADABLE':correctedPlate,status,timestamp:new Date().toISOString()};
    try{localStorage.setItem(LOCAL_REVIEWS_KEY,JSON.stringify(reviews))}catch{}
    return result;
  },

  /**
   * Get list of detections pending operator review (confidence below threshold and not yet reviewed).
   */
  async getPendingReviewItems() {
    const threshold = (window.RoadVisionConfig && window.RoadVisionConfig.DETECTION_CONFIDENCE_THRESHOLD) ? window.RoadVisionConfig.DETECTION_CONFIDENCE_THRESHOLD : 0.6;
    const all = await this.getAll(false, 200);
    return all.filter(det => {
      if (det.reviewed) return false;

      const conf = det.confidence <= 1 ? det.confidence : det.confidence / 100;
      return conf < threshold;
    });
  },

  /**
   * Get pending review items count for sidebar badge.
   */
  async getPendingCount() {
    const pending = await this.getPendingReviewItems();
    return pending.length;
  },

  // Add detection
  async add(detection) {
    const cameraId = getCurrentCameraId();
    try {
      const response = await fetch(`${API_BASE_URL}/api/detections/${cameraId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(detection)
      });
      return await response.json();
    } catch (e) {
      throw e;
    }
  },

  // Delete single detection by ID or plate name
  async delete(id) {
    if (!Number.isSafeInteger(Number(id)) || Number(id) <= 0) throw Error('A saved detection ID is required.');
    const response = await fetch(API_BASE_URL+'/api/detections/'+id,{method:'DELETE'});
    if(!response.ok || !(await response.json()).success)throw Error('Could not delete this detection.');
    try{
      const key='roadvision_last_results_'+getCurrentCameraId();
      const cached=JSON.parse(sessionStorage.getItem(key)||'[]');
      sessionStorage.setItem(key,JSON.stringify(cached.filter(item=>String(item.id)!==String(id))));
    }catch{}
    return {success:true};
  },

  // Clear all detections
  async clearAll() {
    const cameraId=getCurrentCameraId();
    const response=await fetch(API_BASE_URL+'/api/detections/'+encodeURIComponent(cameraId),{method:'DELETE'});
    if(!response.ok)throw Error('Could not clear camera history');
    sessionStorage.removeItem('roadvision_last_results_'+cameraId);
    return response.json();
  },

  // Get stats
  async getStats() {
    const cameraId = getCurrentCameraId();
    try {
      const response = await fetch(`${API_BASE_URL}/api/stats/${cameraId}`);
      if (response.ok) {
        const data = await response.json();
        if (data && data.stats) return data.stats;
      }
    } catch (e) {
      console.warn('Backend stats API failed, computing from current dataset...', e);
    }

    const all = await this.getAll();
    if (!all || all.length === 0) {
      return { total_detections: 0, violations: 0, legal_plates: 0, avg_confidence: 0 };
    }

    const violations = all.filter(d => d.violation && d.violation !== 'None' && d.violation !== 'None (Legal)').length;
    const totalConf = all.reduce((sum, d) => {
      const c = (d.confidence !== undefined && d.confidence <= 1) ? d.confidence * 100 : (d.confidence || 0);
      return sum + c;
    }, 0);
    const avgConf = (totalConf / all.length).toFixed(1);

    return {
      total_detections: all.length,
      violations: violations,
      legal_plates: all.length - violations,
      avg_confidence: parseFloat(avgConf)
    };
  }
};

// Process frame (live monitoring)
async function processFrame(imageBlob) {
  const formData = new FormData();
  formData.append('file', imageBlob, 'frame.jpg');

  const response = await fetch(`${API_BASE_URL}/api/process-frame`, {
    method: 'POST',
    body: formData
  });

  const data = await response.json();
  return data.detections;
}

// Analyze video
async function analyzeVideo(videoFile) {
  const formData = new FormData();
  formData.append('video', videoFile);

  const response = await fetch(`${API_BASE_URL}/analyze-video`, {
    method: 'POST',
    body: formData
  });

  const data = await response.json();
  return data.detections;
}

// Export API
window.RoadVisionAPI = {
  Camera: CameraAPI,
  Detection: DetectionAPI,
  processFrame,
  analyzeVideo,
  getCurrentCameraId
};

