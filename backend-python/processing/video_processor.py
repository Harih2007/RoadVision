"""
RoadVision — Video Processor
Extracts frames from uploaded video, runs YOLO license plate detection
via plate_reader, and assembles detection results.
"""

import logging
import os
import tempfile
from typing import List

import cv2
import numpy as np

from recognition.plate_reader import detect_plates

logger = logging.getLogger(__name__)


def _box_iou(box1, box2):
    """Compute IoU between two [x, y, w, h] boxes."""
    x1, y1, w1, h1 = box1
    x2, y2, w2, h2 = box2
    
    xi1 = max(x1, x2)
    yi1 = max(y1, y2)
    xi2 = min(x1 + w1, x2 + w2)
    yi2 = min(y1 + h1, y2 + h2)
    
    inter_area = max(0, xi2 - xi1) * max(0, yi2 - yi1)
    box1_area = w1 * h1
    box2_area = w2 * h2
    union_area = box1_area + box2_area - inter_area
    
    return inter_area / union_area if union_area > 0 else 0.0


def process_video(
    video_path: str,
    frame_interval: int = 0,
    max_frames_to_process: int = 50,
) -> List[dict]:
    """
    Process a video file: adaptively extract frames, detect plates, and return candidate detections.

    Args:
        video_path: Path to the video file.
        frame_interval: Analyze every Nth frame (0 = auto-calculate based on FPS).
        max_frames_to_process: Upper bound on total frames analyzed to ensure fast response.

    Returns:
        List of dicts with 'bbox', 'crop', 'raw_crop', 'confidence', 'frame_number'
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        logger.error(f"Cannot open video: {video_path}")
        return []

    fps = cap.get(cv2.CAP_PROP_FPS)
    if fps is None or fps <= 1 or np.isnan(fps):
        fps = 30.0

    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    
    # Adaptive interval: sample ~2 frames per second of video
    if frame_interval <= 0:
        calculated_interval = max(int(fps / 2.0), 10)
        # If video is very long, increase interval so we don't exceed max_frames_to_process
        if total_frames > 0 and (total_frames / calculated_interval) > max_frames_to_process:
            calculated_interval = max(calculated_interval, int(total_frames / max_frames_to_process))
        interval = calculated_interval
    else:
        interval = frame_interval

    logger.info(f"Video analysis config: FPS={fps:.1f}, TotalFrames={total_frames}, SamplingInterval={interval}")

    all_detections = []
    frame_number = 0
    processed_count = 0
    recent_detections = []  # list of (box, last_frame_num) for tracking

    try:
        while True:
            ret, frame = cap.read()
            if not ret:
                break

            if frame_number % interval == 0:
                plate_detections = detect_plates(frame, frame_number)
                processed_count += 1

                for det in plate_detections:
                    det['frame_number'] = frame_number
                    det['time_seconds'] = round(frame_number / fps, 5)
                    det['frame_width'] = frame.shape[1]
                    det['frame_height'] = frame.shape[0]
                    box = det['bbox']
                    
                    # Check if this box is tracking a recently seen vehicle in the last 30 frames
                    is_tracked = False
                    for prev_box, prev_frame in recent_detections[-10:]:
                        if frame_number - prev_frame <= int(fps * 1.5):
                            if _box_iou(box, prev_box) > 0.45:
                                is_tracked = True
                                break

                    # If not recently tracked, or if we have few detections, keep it
                    if not is_tracked or len(all_detections) < 10:
                        all_detections.append(det)
                        recent_detections.append((box, frame_number))
                    else:
                        # Keep high-confidence crop update
                        if det['confidence'] > 0.7:
                            all_detections.append(det)
                            recent_detections.append((box, frame_number))

                if processed_count >= max_frames_to_process:
                    logger.info(f"Reached max processed frames limit ({max_frames_to_process}).")
                    break

            frame_number += 1

    except Exception as e:
        logger.error(f"Error processing video at frame {frame_number}: {e}")
    finally:
        cap.release()

    logger.info(
        f"Processed {processed_count} sampled frames (total {frame_number}), found {len(all_detections)} candidate plates"
    )
    return all_detections


def save_upload_to_temp(file_bytes: bytes, suffix: str = '.mp4') -> str:
    """Save uploaded file bytes to a temporary file and return the path."""
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
    tmp.write(file_bytes)
    tmp.close()
    return tmp.name
