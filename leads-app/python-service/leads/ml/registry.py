"""Model files: models/<kind>/<version>/{model.joblib, meta.json} and models/<kind>/current.json.

Promotion swaps current.json atomically (write temp, rename), so a worker scoring at the
same moment loads either the old model or the new one, never half of one. A model is
refused at load time if it was trained with a different scikit-learn version: pickles
across versions can silently predict wrong numbers.
"""

from __future__ import annotations

import json
import os
from datetime import UTC, datetime
from pathlib import Path

import joblib
import sklearn

KINDS = ("price", "hot")


def save(root: Path, kind: str, model, meta: dict) -> str:
    assert kind in KINDS
    version = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    folder = root / kind / version
    folder.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, folder / "model.joblib", compress=3)
    meta = {**meta, "kind": kind, "version": version, "sklearn": sklearn.__version__}
    (folder / "meta.json").write_text(json.dumps(meta, indent=2, default=str))
    tmp = root / kind / "current.json.tmp"
    tmp.write_text(json.dumps({"version": version}))
    os.replace(tmp, root / kind / "current.json")
    return version


def load(root: Path, kind: str):
    """(model, meta) of the promoted model, or (None, None) if none was ever promoted."""
    pointer = root / kind / "current.json"
    if not pointer.exists():
        return None, None
    version = json.loads(pointer.read_text())["version"]
    folder = root / kind / version
    meta = json.loads((folder / "meta.json").read_text())
    if meta.get("sklearn") != sklearn.__version__:
        raise RuntimeError(f"{kind} model {version} was trained with scikit-learn {meta.get('sklearn')}, "
                           f"this worker has {sklearn.__version__}: retrain with `python -m leads.ml.train`")
    return joblib.load(folder / "model.joblib"), meta
