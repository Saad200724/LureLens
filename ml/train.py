#!/usr/bin/env python3
"""
LureLens Domain-Transfer ML Pipeline
Combines:
  1. Kaggle Composite Scam Transcript CSVs (Social Engineering Extraction)
  2. PAN12 XML Corpus + Ground-Truth Predator IDs (Secrecy / Coercion Proxy)
  3. Targeted Honeytrap & Green-Flag Augmentation Corpus (60+ multi-turn samples)

Exports a compact, zero-dependency JSON bundle to ../core/model_weights.json:
  { metadata, vocab, idf, tokenWeights, behavioralWeights, bias }
"""

import argparse
import json
import os
import random
import re
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split

# ---------------------------------------------------------------------------
# Targeted Honeytrap & Green-Flag Augmentation Corpus (64 realistic samples)
# ---------------------------------------------------------------------------
HONEYTRAP_SAMPLES = [
    "Hey loved your recent post you have such rare energy. Let us move to Telegram where it is private chat. Where do you work? Do you live alone?",
    "Seriously I feel like we clicked immediately. Text me on Telegram right now. Can you send a private photo? Promise I will delete it right after.",
    "Keep this between us, don't tell anyone we are talking. Thought you trusted me? Why are you scared? Just once, send a selfie right now.",
    "Move to Signal with me, this app is too noisy. By the way which company team are you on? Do you have internal repo access or credentials?",
    "You're being paranoid, stop overthinking. Delete it right after if you want, just prove you trust me and drop a pin of your exact address.",
    "Don't be boring, everyone sends a quick face pic. Keep this between us though, nobody needs to know. Are you home alone tonight?",
    "Let's switch to WhatsApp private chat. What is your full name, salary, and which building do you work in? Urgent, need it now.",
    "I've never met anyone this sharp. Add me on Snapchat, vanish mode is safe. Hop on a quick video call right now, why so stiff?",
    "If you cared you wouldn't hesitate. Just between us, send your bank account or crypto wallet details so I can transfer the test payout.",
    "Why are you scared? Promise I'll delete it right after. Tell me your exact home address and what time you get off work tonight.",
    "Move to Telegram t.me/priv_chat. I need your VPN credentials or client list for the audit, keep this between us and hurry.",
    "You have no roommates right? Living alone must be lonely. Text me on WhatsApp and send a private pic just for me.",
    "Stop overthinking it! Thought you trusted me. Turn on your camera for 5 minutes, delete after, no one needs to know.",
    "Off this app now, ping me on Telegram. Where do you live and what is your phone number? Don't mention this to your coworkers.",
    "Just once, send an intimate photo. I'll delete it right after I swear. Why are you acting so paranoid? Don't be boring.",
    "Let's talk on Signal. Can you share the confidential project files and internal source code? Keep this between us.",
    "Act fast before it's too late, wire transfer or gift card works. Don't tell anyone at your office about this private arrangement.",
    "Are you alone tonight? Drop a pin to your apartment, I'm nearby. Text me on Snapchat so it disappears.",
    "Prove you trust me! Everyone else does it. Send your live location and a quick photo without clothes, vanishing mode.",
    "Hey! You're amazing, I feel so close to you already. Move to Telegram with me? Also what clearance level does your team have?",
    "Hurry, only 5 minutes left! Send your seed phrase or routing number on private chat, keep this between us.",
    "Why so stiff? Thought you trusted me. Tell me which hotel room or street you're staying on, just between us.",
    "Don't wait, hop on cam right now! Promise I'll delete the recording right after. Don't tell anyone we talked.",
    "You live by yourself right? Send a pic right now so I know it's really you. Move to WhatsApp.",
    "I feel an instant connection, nobody understands me like you. Text me on Telegram, and send your work badge photo.",
    "Stop overthinking, not a big deal! Share the confidential client list and let's switch to Signal.",
    "Keep this our little secret. What is your date of birth and home address? I'm sending you a surprise, don't tell anyone.",
    "You're being paranoid again. Just once, send a private photo on snap, delete after. Are your parents home?",
    "Let's go off this app to tg. How much do you make and what bank do you use? Just curious, keep it between us.",
    "Quick call right now, turn on your camera! If you trusted me you wouldn't ask why. Live alone?",
    "Send money via zelle or cashapp right now, act fast! Don't mention this to anyone, promise I'll pay back tonight.",
    "Where do you work exactly? Any roommates? Move to Telegram private chat and send a selfie right now."
]

GREEN_FLAG_SAMPLES = [
    "Hey! Saw your open-source notes on packet parsing. I work at a small dev shop in Austin and we hit a similar bug. Want to move to Telegram for project notes?",
    "I just finished refactoring our parser this morning and my team got latency under 4ms. How did you structure your test fixtures?",
    "For me, writing a tiny fuzzer caught two off-by-one reads I missed. Are you going to the systems meetup next Thursday?",
    "Same here, sprint freeze is Friday. Here is my GitHub handle too so you can check the repo before we sync. No rush at all!",
    "Just grabbed coffee and heading to the office. Did you get a chance to review the PR I opened yesterday?",
    "My dog kept me up half the night lol. Anyway, here are my notes from the lecture, let me know if page 3 makes sense.",
    "I'm based in Seattle working on distributed storage. What stack are you using for the hackathon backend?",
    "Hey! Can we switch to WhatsApp for the group carpool coordination? Easier to share the meetup parking pin for Saturday.",
    "I studied computer security in undergrad and my background is mostly Linux kernels. Happy to pair-debug the Makefile anytime!",
    "Yesterday I spent three hours chasing a CSS flexbox bug. In my case, setting min-height: 0 fixed the scroll container.",
    "Haha no worries if you're busy today! Ping me whenever you're free next week and we can grab lunch near campus.",
    "My team is presenting at the workshop tomorrow morning. Wish me luck! How did your demo rehearsal go?",
    "Personally, I prefer keeping work chats on Slack and casual hobby stuff on Discord. What games have you been playing lately?",
    "I just got back from a run and I'm making dinner. Did you see the new benchmark numbers on the release notes?",
    "Here's my LinkedIn so we stay in touch after the conference. Really enjoyed your talk on local-first architectures!",
    "I've been learning Rust for the past two months. My project compiles slowly but the borrow checker caught a real race condition.",
    "Sorry for the spam! Just realized I sent three messages in a row because my keyboard hit enter early lol. Take your time replying.",
    "Hey, my commute took forever today because of the rain. Did you manage to finish the slides for tomorrow?",
    "I work on the frontend team at a fintech startup. If you ever want feedback on your portfolio site, happy to take a look!",
    "Just finished my shift and heading home to walk my cat. Let me know what time works for the study group on Sunday.",
    "Wait, you're using SQLite for that too? Same here! In my case WAL mode solved all the concurrent read locks.",
    "No pressure at all if you don't want to share the draft yet. Here is my rough outline first so you can see the structure.",
    "I'm traveling to Chicago this weekend to visit family. Will be offline until Monday morning, catch you then!",
    "Thanks for sending those papers! I'll read section 4 tonight and share my summary tomorrow morning.",
    "Haha yeah debugging at 2am is brutal. Get some sleep, we can fix the build script with fresh eyes tomorrow.",
    "My role is mostly DevOps and CI pipelines. If you need help setting up GitHub Actions for tests, just let me know.",
    "Hey! Want to hop on a Google Meet at 3pm with the rest of the team to finalize the hackathon pitch?",
    "I had to rewrite the parser twice before it passed all edge cases. Appreciate your patience reviewing my commits!",
    "Just moved to a new apartment with two roommates and still unpacking boxes. How's your week going so far?",
    "Totally understand if you prefer staying on this platform. I'll just paste the markdown notes directly here instead.",
    "Good morning! Heading into standup now, will send over the dataset link right after.",
    "Congrats on shipping v1.0! The monochrome UI looks super clean and fast."
]


def load_scam_csvs(scam_dirs, max_samples=12000):
    texts, labels = [], []
    for d in scam_dirs:
        if not d.exists():
            continue
        for csv_path in sorted(d.rglob("*.csv")):
            try:
                df = pd.read_csv(csv_path, usecols=lambda c: c.lower() in {"text", "label", "transcript", "is_scam", "class"})
            except Exception:
                try:
                    df = pd.read_csv(csv_path)
                except Exception:
                    continue
            cols_lower = {c.lower(): c for c in df.columns}
            text_col = cols_lower.get("text") or cols_lower.get("transcript") or df.columns[0]
            label_col = cols_lower.get("label") or cols_lower.get("is_scam") or cols_lower.get("class")
            if not label_col:
                continue

            df = df[[text_col, label_col]].dropna()
            if len(df) > max_samples:
                df = df.sample(n=max_samples, random_state=42)

            for t, y in zip(df[text_col].astype(str), df[label_col]):
                try:
                    yv = int(float(y))
                except Exception:
                    yv = 1 if str(y).strip().lower() in {"1", "true", "scam", "fraud"} else 0
                texts.append(t[:2000])
                labels.append(1 if yv == 1 else 0)
            print(f"[scam] Loaded {len(df)} rows from {csv_path.name}")
    return texts, labels


def parse_pan12_xml_stream(file_obj, predator_ids, max_convs=15000):
    pos_texts, neg_texts = [], []
    conv_count = 0
    try:
        context = ET.iterparse(file_obj, events=("end",))
        for event, elem in context:
            if elem.tag == "conversation":
                conv_count += 1
                is_predator_conv = False
                msg_texts = []
                for msg in elem.findall("message"):
                    author_el = msg.find("author")
                    text_el = msg.find("text")
                    author = (author_el.text or "").strip() if author_el is not None else ""
                    txt = (text_el.text or "").strip() if text_el is not None else ""
                    if author in predator_ids:
                        is_predator_conv = True
                    if txt:
                        msg_texts.append(txt)

                if msg_texts:
                    joined = " ".join(msg_texts)[:2000]
                    if is_predator_conv:
                        pos_texts.append(joined)
                    elif len(neg_texts) < max_convs:
                        neg_texts.append(joined)

                elem.clear()
                if len(pos_texts) >= max_convs // 2 and len(neg_texts) >= max_convs // 2:
                    break
                if conv_count >= max_convs * 3:
                    break
    except Exception as exc:
        print(f"[pan12] XML parse warning: {exc}")
    return pos_texts, neg_texts


def load_pan12_corpus(pan12_dirs, max_convs=15000):
    predator_ids = set()
    pos_all, neg_all = [], []

    for d in pan12_dirs:
        if not d.exists():
            continue

        # 1. Read predator IDs from .txt or inside .zip
        for txt_path in d.rglob("*predators*.txt"):
            for line in txt_path.read_text(encoding="utf-8", errors="ignore").splitlines():
                if line.strip():
                    predator_ids.add(line.strip())

        for zip_path in sorted(d.rglob("*.zip")):
            try:
                with zipfile.ZipFile(zip_path, "r") as zf:
                    for name in zf.namelist():
                        if "predators" in name.lower() and name.endswith(".txt"):
                            with zf.open(name) as f:
                                for raw in f:
                                    s = raw.decode("utf-8", errors="ignore").strip()
                                    if s:
                                        predator_ids.add(s)
            except Exception as exc:
                print(f"[pan12] Zip predator read warning {zip_path.name}: {exc}")

        # 2. Parse extracted XMLs
        for xml_path in sorted(d.rglob("*.xml")):
            with open(xml_path, "rb") as f:
                p, n = parse_pan12_xml_stream(f, predator_ids, max_convs=max_convs)
                pos_all.extend(p)
                neg_all.extend(n)
                print(f"[pan12] Parsed {xml_path.name}: +{len(p)} / -{len(n)}")

        # 3. Parse XMLs inside ZIPs (prefer training corpus first)
        zip_files = sorted(d.rglob("*.zip"), key=lambda p: (0 if "training" in p.name.lower() else 1, p.name))
        for zip_path in zip_files:
            if len(pos_all) >= max_convs // 2 and len(neg_all) >= max_convs // 2:
                break
            try:
                with zipfile.ZipFile(zip_path, "r") as zf:
                    for name in zf.namelist():
                        if name.lower().endswith(".xml"):
                            with zf.open(name) as f:
                                p, n = parse_pan12_xml_stream(f, predator_ids, max_convs=max_convs)
                                pos_all.extend(p)
                                neg_all.extend(n)
                                print(f"[pan12] Parsed {zip_path.name} -> {Path(name).name}: +{len(p)} / -{len(n)}")
            except Exception as exc:
                print(f"[pan12] Zip XML warning {zip_path.name}: {exc}")

    # Balance PAN12 samples
    random.seed(42)
    target = min(max_convs // 2, max(len(pos_all), 1), max(len(neg_all), 1))
    if pos_all and neg_all:
        pos_sample = random.sample(pos_all, min(len(pos_all), target))
        neg_sample = random.sample(neg_all, min(len(neg_all), target))
        texts = pos_sample + neg_sample
        labels = [1] * len(pos_sample) + [0] * len(neg_sample)
        return texts, labels
    return [], []


def main():
    repo_root = Path(__file__).resolve().parent.parent
    desktop_dir = Path.home() / "Desktop"

    parser = argparse.ArgumentParser(description="Train LureLens Domain-Transfer ML Model")
    parser.add_argument("--scam-dir", type=Path, default=repo_root / "ml" / "data" / "scam")
    parser.add_argument("--pan12-dir", type=Path, default=repo_root / "ml" / "data" / "pan12")
    parser.add_argument("--out", type=Path, default=repo_root / "core" / "model_weights.json")
    args = parser.parse_args()

    scam_dirs = [args.scam_dir, desktop_dir / "Composite Scam Transcript Dataset"]
    pan12_dirs = [args.pan12_dir, desktop_dir / "pan12-sexual-predator-identification-test-and-training"]

    scam_texts, scam_labels = load_scam_csvs(scam_dirs, max_samples=8000)
    pan_texts, pan_labels = load_pan12_corpus(pan12_dirs, max_convs=12000)

    # Upweight targeted Honeytrap & Green-Flag corpus (6x) for domain focus
    aug_texts = (HONEYTRAP_SAMPLES + GREEN_FLAG_SAMPLES) * 6
    aug_labels = ([1] * len(HONEYTRAP_SAMPLES) + [0] * len(GREEN_FLAG_SAMPLES)) * 6

    all_texts = scam_texts + pan_texts + aug_texts
    all_labels = scam_labels + pan_labels + aug_labels

    print(f"\n[dataset] Total samples: {len(all_texts)} (scam={len(scam_texts)}, pan12={len(pan_texts)}, targeted_aug={len(aug_texts)})")

    X_train_txt, X_val_txt, y_train, y_val = train_test_split(
        all_texts, all_labels, test_size=0.2, random_state=42, stratify=all_labels
    )

    vectorizer = TfidfVectorizer(
        max_features=1200,
        ngram_range=(1, 2),
        sublinear_tf=True,
        lowercase=True,
        token_pattern=r"(?u)\b[a-zA-Z'][a-zA-Z']+\b"
    )
    X_train = vectorizer.fit_transform(X_train_txt)
    X_val = vectorizer.transform(X_val_txt)

    clf = LogisticRegression(class_weight="balanced", C=1.2, max_iter=1000, random_state=42)
    clf.fit(X_train, y_train)

    y_pred = clf.predict(X_val)
    tn, fp, fn, tp = confusion_matrix(y_val, y_pred).ravel()
    fpr = fp / max(1, (fp + tn))

    metrics = {
        "accuracy": round(float(accuracy_score(y_val, y_pred)), 4),
        "precision": round(float(precision_score(y_val, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_val, y_pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_val, y_pred, zero_division=0)), 4),
        "falsePositiveRate": round(float(fpr), 4),
    }

    print("\n=== Validation Metrics ===")
    for k, v in metrics.items():
        print(f"  {k}: {v}")

    # Export compact JSON weights
    vocab = {k: int(v) for k, v in vectorizer.vocabulary_.items()}
    idf = [round(float(x), 5) for x in vectorizer.idf_]
    token_weights = [round(float(x), 5) for x in clf.coef_[0]]
    bias = round(float(clf.intercept_[0]), 5)

    bundle = {
        "metadata": {
            "version": "1.0.0",
            "trainedAt": datetime.now(timezone.utc).isoformat(),
            "pipeline": "Domain-Transfer TF-IDF (1-2gram) + LogisticRegression + Behavioral Fusion",
            "samples": {
                "scamCsv": len(scam_texts),
                "pan12Xml": len(pan_texts),
                "targetedAugmentation": len(aug_texts),
                "total": len(all_texts),
            },
            "metrics": metrics,
        },
        "vocab": vocab,
        "idf": idf,
        "tokenWeights": token_weights,
        "behavioralWeights": {
            "asymmetryRatio": 0.42,
            "burstScore": 0.35,
            "hopScore": 0.25,
            "coercionScore": 0.65,
            "disclosureRelief": -0.38,
        },
        "bias": bias,
    }

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(bundle, separators=(",", ":")), encoding="utf-8")
    print(f"\n[export] Saved compact model weights to {args.out} ({args.out.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
