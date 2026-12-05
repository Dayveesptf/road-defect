# RoadVision frontend

React + TypeScript + Vite + Tailwind CSS frontend for the Road Surface Defect Classification API.

## Requirements
- Node.js 20.19+ or 22.12+
- The FastAPI service running at `http://127.0.0.1:8000`

## Setup

1. Extract this folder.
2. Open a terminal in this folder.
3. Install packages:

   ```bash
   npm install
   ```

4. Copy `.env.example` to `.env` (or create `.env`) and confirm:

   ```env
   VITE_API_URL=http://127.0.0.1:8000
   ```

5. Start the frontend:

   ```bash
   npm run dev
   ```

6. Open `http://127.0.0.1:5173`.

## Run both services

Keep the Python API running in one terminal:

```bash
cd road-defect/api
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Run this frontend in a second terminal:

```bash
cd road-defect-frontend
npm install
npm run dev
```

## API contract

The frontend expects:
- `GET /health`
- `POST /predict` with multipart form field `file`

The prediction response should contain `success`, `filename`, `prediction`, `confidence`, and `probabilities`.

## Features
- Image upload and preview
- Drag-and-drop upload
- Client-side image type and 10 MB size checks
- FastAPI prediction request
- Predicted category and confidence
- Probability breakdown for all classes
- Browser-local recent prediction history
- Downloadable plain-text prediction report
- Responsive layout

## Important
History is stored only in the current browser's local storage. It is not a shared database and does not sync across devices. The classifier assigns one label to the whole image; it does not draw bounding boxes or identify defect locations.
