# Visual Curiosity Experiment

A browser-based 3D environment for studying curiosity-driven exploration in people and in AI agents. I built it in 2025 as a Research Assistant at the University of Auckland, for a joint AI and psychology project.

The original experiment ran in an OpenAI Gym setup. I moved it to the web with Three.js so the same 3D scenes can be explored by human participants in a browser and by a curiosity-driven (ICM) agent, and both produce data in the same format.

## How it works

- The viewer loads a series of 3D objects (`.glb` models) in four variants each: original or elongated shape, glossy or matte surface.
- The user rotates each object with the arrow keys. Rotation is relative to the camera, so controls feel the same from every angle.
- For every action, the front end captures a screenshot before and after the move, along with the object's yaw and pitch. It sends them to a small Flask server.
- The server saves the screenshots and appends one row per step to `record.csv` (session, model, action, before and after images, angles). Each row is a state, action, next-state transition, the same shape of data a curiosity-driven RL agent learns from.
- Human sessions have a countdown timer, a capped number of interactions per object, and a randomised model order.

## Files

| File | Purpose |
|---|---|
| `index.html`, `main.js` | Experiment page for human participants |
| `main_for_ai.js` | A simpler viewer driven step by step for the AI agent |
| `server.py` | Flask endpoint that stores screenshots and step records |
| `reset_data.py` | Clears screenshots and resets `record.csv` |
| `cut_image.py`, `getModelList.py` | Helper scripts for preparing images and the model list |

## Running it

The 3D models, background images and recorded data belong to the research project and are not included. Put your own `.glb` files in `public/models/` to try it.

```bash
npm install
npm run dev              # front end on http://localhost:5173
pip install flask flask-cors
python server.py         # recorder on http://127.0.0.1:5000
```

## Tech stack

Three.js, Vite, JavaScript, Python, Flask
