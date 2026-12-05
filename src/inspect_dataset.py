import argparse
import csv
import hashlib
import json
from collections import Counter
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
SPLIT_CANDIDATES = {
    "train": ["train"],
    "valid": ["valid", "val", "validation"],
    "test": ["test"],
}
KNOWN_CLASSES = ["cracks", "potholes", "uneven surfaces"]


def find_split_dirs(root: Path):
    found = {}
    for canonical, candidates in SPLIT_CANDIDATES.items():
        for name in candidates:
            candidate = root / name
            if candidate.is_dir():
                found[canonical] = candidate
                break
    missing = set(SPLIT_CANDIDATES) - set(found)
    if missing:
        raise SystemExit(f"Missing split folder(s): {', '.join(sorted(missing))}")
    return found


def image_files(folder: Path):
    return sorted(p for p in folder.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTS)


def sha256(path: Path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def make_contact_sheets(records, output_dir: Path, per_sheet=100):
    output_dir.mkdir(parents=True, exist_ok=True)
    thumb_w, thumb_h, label_h, columns = 150, 105, 25, 8

    for start in range(0, len(records), per_sheet):
        batch = records[start:start + per_sheet]
        rows = (len(batch) + columns - 1) // columns
        sheet = Image.new("RGB", (columns * thumb_w, rows * (thumb_h + label_h)), "white")
        draw = ImageDraw.Draw(sheet)

        for offset, rec in enumerate(batch):
            index = start + offset
            path = Path(rec["absolute_path"])
            x_cell = (offset % columns) * thumb_w
            y_cell = (offset // columns) * (thumb_h + label_h)
            try:
                with Image.open(path) as im:
                    im = ImageOps.exif_transpose(im).convert("RGB")
                    im.thumbnail((thumb_w - 8, thumb_h - 8))
                    x = x_cell + (thumb_w - im.width) // 2
                    y = y_cell + (thumb_h - im.height) // 2
                    sheet.paste(im, (x, y))
            except Exception:
                draw.rectangle((x_cell + 3, y_cell + 3, x_cell + thumb_w - 3, y_cell + thumb_h - 3), outline="red")
                draw.text((x_cell + 8, y_cell + 8), "UNREADABLE", fill="red")

            label = f'{index} | {rec["split"]} | {path.name[:13]}'
            draw.text((x_cell + 3, y_cell + thumb_h + 2), label, fill="black")

        out = output_dir / f"unknown_{start // per_sheet + 1:03d}.jpg"
        sheet.save(out, quality=88)


def main():
    parser = argparse.ArgumentParser(description="Inspect road-damage dataset and create an unknown-image review CSV.")
    parser.add_argument("--dataset", required=True, help="Path to extracted Roboflow dataset root")
    parser.add_argument("--output", default="review", help="Review output directory")
    args = parser.parse_args()

    root = Path(args.dataset).expanduser().resolve()
    out = Path(args.output).expanduser().resolve()
    if not root.is_dir():
        raise SystemExit(f"Dataset directory does not exist: {root}")

    splits = find_split_dirs(root)
    report = {"dataset_root": str(root), "splits": {}, "unknown_images": 0, "unreadable_images": [], "exact_duplicate_groups": []}
    review_records = []
    hash_locations = {}

    for split, split_dir in splits.items():
        counts = Counter()
        for class_name in KNOWN_CLASSES + ["unknown"]:
            class_dir = split_dir / class_name
            if not class_dir.is_dir():
                counts[class_name] = 0
                continue
            files = image_files(class_dir)
            counts[class_name] = len(files)

            for path in files:
                try:
                    with Image.open(path) as im:
                        im.verify()
                    digest = sha256(path)
                    hash_locations.setdefault(digest, []).append(str(path.relative_to(root)))
                except Exception as exc:
                    report["unreadable_images"].append({
                        "path": str(path.relative_to(root)),
                        "error": str(exc),
                    })

                if class_name == "unknown":
                    review_records.append({
                        "index": len(review_records),
                        "split": split,
                        "source_path": path.relative_to(root).as_posix(),
                        "decision": "",
                        "absolute_path": str(path),
                    })

        report["splits"][split] = dict(counts)

    report["unknown_images"] = len(review_records)
    report["exact_duplicate_groups"] = [paths for paths in hash_locations.values() if len(paths) > 1]

    out.mkdir(parents=True, exist_ok=True)
    csv_path = out / "unknown_review.csv"
    with csv_path.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=["index", "split", "source_path", "decision"])
        writer.writeheader()
        for rec in review_records:
            writer.writerow({k: rec[k] for k in writer.fieldnames})

    make_contact_sheets(review_records, out / "contact_sheets")
    (out / "dataset_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(f"Dataset inspected: {root}")
    print(f"Unknown images requiring manual review: {len(review_records)}")
    print(f"Review CSV: {csv_path}")
    print(f"Contact sheets: {out / 'contact_sheets'}")
    print(f"Unreadable images found: {len(report['unreadable_images'])}")
    print(f"Exact duplicate groups found: {len(report['exact_duplicate_groups'])}")
    print("Next: fill the decision column with normal_road or discard, then run prepare_dataset.py.")


if __name__ == "__main__":
    main()
