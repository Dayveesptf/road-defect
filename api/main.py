
import json
from pathlib import Path
from io import BytesIO

import numpy as np
import tensorflow as tf

from PIL import Image, UnidentifiedImageError
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware


# --------------------------------------------------
# PATHS
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_PATH = BASE_DIR / "model" / "best_road_defect_model.keras"
CLASS_NAMES_PATH = BASE_DIR / "model" / "class_names.json"


# --------------------------------------------------
# LOAD MODEL AND CLASS NAMES
# --------------------------------------------------

if not MODEL_PATH.exists():
    raise FileNotFoundError(f"Model file not found: {MODEL_PATH}")

if not CLASS_NAMES_PATH.exists():
    raise FileNotFoundError(
        f"Class names file not found: {CLASS_NAMES_PATH}"
    )

print("Loading road defect classification model...")

model = tf.keras.models.load_model(MODEL_PATH)

with open(CLASS_NAMES_PATH, "r", encoding="utf-8") as file:
    class_data = json.load(file)

# Supports either a simple list or an object containing class_names.
if isinstance(class_data, dict):
    CLASS_NAMES = class_data.get("class_names", class_data.get("classes"))
else:
    CLASS_NAMES = class_data

if not isinstance(CLASS_NAMES, list) or not CLASS_NAMES:
    raise ValueError("class_names.json must contain a non-empty class list.")

if len(CLASS_NAMES) != int(model.output_shape[-1]):
    raise ValueError(
        "The number of class names does not match the model output."
    )

print("Model loaded successfully.")
print("Classes:", CLASS_NAMES)


# --------------------------------------------------
# FASTAPI APPLICATION
# --------------------------------------------------

app = FastAPI(
    title="Road Defect Classification API",
    description=(
        "An image classification API that identifies road surface "
        "conditions using a trained MobileNetV2 model."
    ),
    version="1.0.0",
)


# --------------------------------------------------
# CORS CONFIGURATION
# --------------------------------------------------

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://road-defect-tau.vercel.app/"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --------------------------------------------------
# IMAGE PREPROCESSING
# --------------------------------------------------

def preprocess_image(image_bytes: bytes) -> np.ndarray:
    """
    Converts an uploaded image into the input format expected
    by the trained model.
    """

    try:
        image = Image.open(BytesIO(image_bytes))
        image = image.convert("RGB")
        image = image.resize((224, 224))

        image_array = np.asarray(image, dtype=np.float32)

        # Add batch dimension: (224, 224, 3) -> (1, 224, 224, 3)
        image_array = np.expand_dims(image_array, axis=0)

        return image_array

    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is not a valid image."
        )


# --------------------------------------------------
# HEALTH CHECK
# --------------------------------------------------

@app.get("/")
def root():
    return {
        "message": "Road Defect Classification API is running.",
        "model": "MobileNetV2",
        "classes": CLASS_NAMES,
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "model_loaded": True,
    }


# --------------------------------------------------
# ROAD DEFECT PREDICTION
# --------------------------------------------------

@app.post("/predict")
async def predict_road_defect(file: UploadFile = File(...)):

    # Check the uploaded file type.
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=400,
            detail="Please upload a valid image file."
        )

    # Read uploaded image.
    image_bytes = await file.read()

    if not image_bytes:
        raise HTTPException(
            status_code=400,
            detail="The uploaded image is empty."
        )

    # Limit upload size to 10 MB.
    if len(image_bytes) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail="Image size must not exceed 10 MB."
        )

    # Preprocess image.
    processed_image = preprocess_image(image_bytes)

    try:
        # Run model prediction.
        predictions = model.predict(
            processed_image,
            verbose=0
        )

        probabilities = np.asarray(predictions[0], dtype=float)

        if probabilities.size != len(CLASS_NAMES):
            raise ValueError("Unexpected number of model outputs.")

        predicted_index = int(np.argmax(probabilities))

        predicted_class = CLASS_NAMES[predicted_index]

        confidence = float(probabilities[predicted_index]) * 100

        # Return probabilities for every category.
        class_probabilities = {
            class_name: round(float(probability) * 100, 2)
            for class_name, probability in zip(
                CLASS_NAMES,
                probabilities
            )
        }

        return {
            "success": True,
            "filename": file.filename,
            "prediction": predicted_class,
            "confidence": round(confidence, 2),
            "probabilities": class_probabilities,
        }

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Prediction failed: {str(error)}"
        )
