import json
import subprocess
import sys
from pathlib import Path

import joblib
import pytest
import sklearn.base
from sklearn.dummy import DummyRegressor
from sklearn.exceptions import InconsistentVersionWarning

import predict_v2

AI_DIR = Path(__file__).resolve().parent.parent


def test_load_model_refuses_a_pickle_from_another_sklearn_version(tmp_path, monkeypatch):
    # scikit-learn stamps every pickled estimator with its own version; pose as an older one.
    monkeypatch.setattr(sklearn.base, "__version__", "1.5.0")
    path = tmp_path / "old_model.pkl"
    joblib.dump({"models": {"food": DummyRegressor().fit([[0.0]], [1.0])}}, path)
    monkeypatch.undo()

    with pytest.raises(InconsistentVersionWarning, match="from version 1.5.0"):
        predict_v2.load_model(path)


def test_script_predicts_a_non_negative_amount_per_category_with_the_committed_model():
    # The 11 positional arguments, in the order budget.routes.ts sends them.
    args = ["5500", "6", "900", "300", "400", "200", "350", "150", "100", "120", "2520"]

    result = subprocess.run(
        [sys.executable, str(AI_DIR / "predict_v2.py"), *args],
        capture_output=True, text=True, timeout=60, check=True,
    )

    predictions = json.loads(result.stdout)
    assert "error" not in predictions
    assert set(predictions) == set(predict_v2.CATEGORIES)
    assert all(isinstance(v, float) and v >= 0 for v in predictions.values())
