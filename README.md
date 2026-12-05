# Road Surface Defect Classification — Data Preparation

This toolkit prepares the Roboflow folder-format dataset for a five-class
image-classification project:

- cracks
- potholes
- uneven surfaces
- normal_road (only manually approved images from `unknown`)

Unrelated images from `unknown` are excluded. The original dataset is never
modified.

## 1. Expected source structure

```text
your-dataset/
├── train/
│   ├── cracks/
│   ├── potholes/
│   ├── uneven surfaces/
│   └── unknown/
├── valid/
│   ├── cracks/
│   ├── potholes/
│   ├── uneven surfaces/
│   └── unknown/
└── test/
    ├── cracks/
    ├── potholes/
    ├── uneven surfaces/
    └── unknown/
```

The toolkit also accepts `val/` instead of `valid/`.

## 2. Create a Python environment (Windows PowerShell)

```powershell
py -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

If PowerShell blocks activation, use Command Prompt:

```cmd
.venv\Scripts\activate.bat
```

## 3. Generate the unknown-image review list

From this toolkit folder:

```powershell
python src/inspect_dataset.py --dataset "C:\path\to\your-dataset" --output review
```

This creates:
- `review/unknown_review.csv`
- `review/contact_sheets/unknown_001.jpg`, etc.
- `review/dataset_report.json`

Open `unknown_review.csv` in Excel. For each row, fill in the `decision` column
with exactly one of:

- `normal_road` — the image clearly shows a normal/undamaged road surface
- `discard` — unrelated image, unclear image, or not suitable for this project

Leave no decisions blank. Do not mark an image as `normal_road` just because it
contains a road somewhere; the road surface must be the meaningful subject.

The CSV includes the split (`train`, `valid`, or `test`). Do not change it.

## 4. Build the cleaned dataset

After completing the CSV:

```powershell
python src/prepare_dataset.py --dataset "C:\path\to\your-dataset" --review-csv review/unknown_review.csv --output "C:\path\to\road-defect-clean"
```

The output will look like:

```text
road-defect-clean/
├── train/
│   ├── cracks/
│   ├── potholes/
│   ├── uneven surfaces/
│   └── normal_road/
├── valid/
│   └── ...
├── test/
│   └── ...
└── dataset_report.json
```

Only approved `normal_road` samples are copied from `unknown`. All other
unknown images are excluded. Existing class images are copied without changing
their labels or split.

## 5. Important academic/data-quality checks

- Review every unknown image. Do not train with the `unknown` folder as a
  class: it mixes unrelated content with normal roads.
- The Roboflow README reports that augmentation was applied. Check for related
  or near-duplicate source images across train/validation/test before claiming
  an unbiased evaluation. This toolkit reports exact SHA-256 duplicates, but
  exact hashes cannot detect resized, cropped, or augmented variants.
- Keep the test set untouched until final evaluation.
- Do not describe model confidence as guaranteed correctness.
- The Roboflow export README states CC BY 4.0. Retain attribution to the
  dataset creator/source in your project documentation and verify the source
  page's current licence and attribution requirements.

## 6. Next stage

Once the cleaned dataset is generated, the next step is the TensorFlow/Keras
training pipeline (MobileNetV2 transfer learning), followed by evaluation using
accuracy, precision, recall, F1-score and a confusion matrix.
