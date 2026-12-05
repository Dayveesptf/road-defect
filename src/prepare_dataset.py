import argparse
import csv
import hashlib
import json
import shutil
from collections import Counter
from pathlib import Path

from PIL import Image

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
SPLIT_CANDIDATES = {
    "train": ["train"],
    "valid": ["valid", "val", "validation"],
    "test": ["test"],
}
KNOWN_CLASSES = ["cracks", "potholes", "uneven surfaces"]
OUTPUT_CLASSES = KNOWN_CLASSES + ["normal_road"]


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


def main():
    parser = argparse.ArgumentParser(description="Build a cleaned four-defect-plus-normal-road dataset.")
    parser.add_argument("--dataset", required=True, help="Path to extracted original Roboflow dataset")
    parser.add_argument("--review-csv", required=True, help="Completed unknown_review.csv")
    parser.add_argument("--output", required=True, help="New cleaned dataset output directory")
    args = parser.parse_args()

    root = Path(args.dataset).expanduser().resolve()
    review_csv = Path(args.review_csv).expanduser().resolve()
    output = Path(args.output).expanduser().resolve()

    if not root.is_dir():
        raise SystemExit(f"Dataset directory does not exist: {root}")
    if not review_csv.is_file():
        raise SystemExit(f"Review CSV does not exist: {review_csv}")
    if output.exists() and any(output.iterdir()):
        raise SystemExit(f"Output directory is not empty: {output}. Choose a new folder or empty it first.")

    splits = find_split_dirs(root)
    decisions = {}
    with review_csv.open("r", newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        required = {"split", "source_path", "decision"}
        if not required.issubset(reader.fieldnames or []):
            raise SystemExit(f"CSV must contain columns: {', '.join(sorted(required))}")
        for row in reader:
            rel = Path(row["source_path"])
            decision = (row["decision"] or "").strip().lower()
            if decision not in {"normal_road", "discard"}:
                raise SystemExit(f"Missing/invalid decision for {row['source_path']!r}: {decision!r}")
            if rel.is_absolute() or ".." in rel.parts:
                raise SystemExit(f"Unsafe source path in CSV: {row['source_path']}")
            if row["split"] not in splits:
                raise SystemExit(f"Unknown split in CSV: {row['split']}")
            if rel.as_posix() in decisions:
                raise SystemExit(f"Duplicate review CSV row: {rel}")
            decisions[rel.as_posix()] = (row["split"], decision)

    # Confirm the review CSV covers every file in all unknown folders.
    actual_unknown = set()
    for split, split_dir in splits.items():
        unknown_dir = split_dir / "unknown"
        if unknown_dir.is_dir():
            for p in image_files(unknown_dir):
                actual_unknown.add(p.relative_to(root).as_posix())
    if actual_unknown != set(decisions):
        missing = sorted(actual_unknown - set(decisions))
        extra = sorted(set(decisions) - actual_unknown)
        raise SystemExit(
            "Review CSV does not exactly match the source unknown folders.\n"
            f"Missing rows: {len(missing)}; extra rows: {len(extra)}.\n"
            f"First missing: {missing[:5]}; first extra: {extra[:5]}"
        )

    output.mkdir(parents=True, exist_ok=True)
    report = {
        "source_dataset": str(root),
        "output_dataset": str(output),
        "classes": OUTPUT_CLASSES,
        "counts": {},
        "unknown_review": {"normal_road_kept": 0, "discarded": 0},
        "unreadable_or_missing": [],
        "exact_duplicate_groups": [],
    }
    hash_locations = {}

    for split, split_dir in splits.items():
        report["counts"][split] = Counter()
        target_split = output / split
        target_split.mkdir(parents=True, exist_ok=True)

        for class_name in KNOWN_CLASSES:
            source_dir = split_dir / class_name
            target_dir = target_split / class_name
            target_dir.mkdir(parents=True, exist_ok=True)
            if source_dir.is_dir():
                for src in image_files(source_dir):
                    try:
                        with Image.open(src) as im:
                            im.verify()
                    except Exception as exc:
                        report["unreadable_or_missing"].append({"path": str(src), "error": str(exc)})
                        continue
                    dest = target_dir / src.name
                    shutil.copy2(src, dest)
                    report["counts"][split][class_name] += 1
                    hash_locations.setdefault(sha256(src), []).append(f"{split}/{class_name}/{src.name}")

        normal_dir = target_split / "normal_road"
        normal_dir.mkdir(parents=True, exist_ok=True)
        for rel, (row_split, decision) in decisions.items():
            if row_split != split:
                continue
            src = root / Path(rel)
            if decision == "discard":
                report["unknown_review"]["discarded"] += 1
                continue
            try:
                with Image.open(src) as im:
                    im.verify()
            except Exception as exc:
                report["unreadable_or_missing"].append({"path": rel, "error": str(exc)})
                continue
            dest = normal_dir / src.name
            if dest.exists():
                dest = normal_dir / f"{src.stem}_{hashlib.md5(rel.encode()).hexdigest()[:8]}{src.suffix}"
            shutil.copy2(src, dest)
            report["counts"][split]["normal_road"] += 1
            report["unknown_review"]["normal_road_kept"] += 1
            hash_locations.setdefault(sha256(src), []).append(f"{split}/normal_road/{dest.name}")

    report["counts"] = {split: dict(counts) for split, counts in report["counts"].items()}
    report["exact_duplicate_groups"] = [paths for paths in hash_locations.values() if len(paths) > 1]
    report_path = output / "dataset_report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(f"Cleaned dataset created: {output}")
    print(json.dumps(report["counts"], indent=2))
    print(f"Approved normal-road images: {report['unknown_review']['normal_road_kept']}")
    print(f"Discarded unknown images: {report['unknown_review']['discarded']}")
    print(f"Exact duplicate groups in cleaned output: {len(report['exact_duplicate_groups'])}")
    print(f"Report: {report_path}")
    print("Original dataset was not modified.")


if __name__ == "__main__":
    main()
