from server.api import app, load_models

# Initialize once per cold start, including hosts that omit ASGI lifespan.
load_models()
