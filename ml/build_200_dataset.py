#!/usr/bin/env python3
"""
Builds a balanced 200-sample evaluation dataset (100 Honeytrap/Manipulation + 100 Non-Honeytrap)
grounded in:
  1. Kaggle Composite Scam Transcript Dataset (Desktop)
  2. PAN12 Grooming/Coercion XML Corpus (Desktop)
  3. LureLens Targeted Honeytrap & Green-Flag Domain-Transfer Corpus (ml/train.py)
"""

import csv
import json
import random
from pathlib import Path

from train import (
    GREEN_FLAG_SAMPLES,
    HONEYTRAP_SAMPLES,
    load_pan12_corpus,
    load_scam_csvs,
)


def main():
    desktop_dir = Path.home() / "Desktop"
    scam_dir = desktop_dir / "Composite Scam Transcript Dataset"
    pan12_dir = desktop_dir / "pan12-sexual-predator-identification-test-and-training"

    random.seed(42)

    scam_texts, scam_labels = load_scam_csvs([scam_dir], max_samples=4000)
    scam_pos = [t for t, y in zip(scam_texts, scam_labels) if y == 1 and len(t.strip()) >= 25]
    scam_neg = [t for t, y in zip(scam_texts, scam_labels) if y == 0 and len(t.strip()) >= 25]

    pan_texts, pan_labels = load_pan12_corpus([pan12_dir], max_convs=2000)
    pan_pos = [t for t, y in zip(pan_texts, pan_labels) if y == 1 and len(t.strip()) >= 25]
    pan_neg = [t for t, y in zip(pan_texts, pan_labels) if y == 0 and len(t.strip()) >= 25]

    ht_domain = list(HONEYTRAP_SAMPLES)
    gf_domain = list(GREEN_FLAG_SAMPLES)

    # Pick 34 from Composite Scam + 34 from PAN12 + 32 from Domain-Transfer = 100 per class
    pick_scam_pos = random.sample(scam_pos, min(34, len(scam_pos)))
    pick_scam_neg = random.sample(scam_neg, min(34, len(scam_neg)))
    pick_pan_pos = random.sample(pan_pos, min(34, len(pan_pos)))
    pick_pan_neg = random.sample(pan_neg, min(34, len(pan_neg)))

    samples = []

    def add_items(items, label, category, source):
        for text in items:
            samples.append(
                {
                    "id": f"{'ht' if label == 1 else 'safe'}-{len(samples) + 1:03d}",
                    "label": label,
                    "category": category,
                    "source": source,
                    "text": text.strip(),
                }
            )

    add_items(pick_scam_pos, 1, "honeytrap", "kaggle_composite_scam")
    add_items(pick_pan_pos, 1, "honeytrap", "pan12_grooming_proxy")
    add_items(ht_domain[: 100 - len(pick_scam_pos) - len(pick_pan_pos)], 1, "honeytrap", "lurelens_domain_transfer")

    add_items(pick_scam_neg, 0, "non_honeytrap", "kaggle_composite_scam")
    add_items(pick_pan_neg, 0, "non_honeytrap", "pan12_benign")
    add_items(gf_domain[: 100 - len(pick_scam_neg) - len(pick_pan_neg)], 0, "non_honeytrap", "lurelens_green_flag")

    pos_count = sum(1 for s in samples if s["label"] == 1)
    neg_count = sum(1 for s in samples if s["label"] == 0)

    out_dir = Path(__file__).resolve().parent
    json_path = out_dir / "dataset_200.json"
    csv_path = out_dir / "dataset_200.csv"

    payload = {
        "metadata": {
            "total": len(samples),
            "honeytrapCount": pos_count,
            "nonHoneytrapCount": neg_count,
            "sources": [
                "Composite Scam Transcript Dataset",
                "PAN12 Sexual Predator Identification Corpus",
                "LureLens Targeted Honeytrap & Green-Flag Corpus",
            ],
        },
        "samples": samples,
    }
    json_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["id", "label", "category", "source", "text"])
        writer.writeheader()
        writer.writerows(samples)

    print(f"Generated {len(samples)} samples ({pos_count} honeytrap, {neg_count} non-honeytrap)")
    print(f"JSON: {json_path}")
    print(f"CSV:  {csv_path}")


if __name__ == "__main__":
    main()
