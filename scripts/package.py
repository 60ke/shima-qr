"""Build a Chrome Web Store ZIP with the manifest at the archive root."""
import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("destination", type=Path)
args = parser.parse_args()
args.destination.parent.mkdir(parents=True, exist_ok=True)
with ZipFile(args.destination, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
    source = root / "extension"
    for path in sorted(source.rglob("*")):
        if path.is_file() and not path.name.startswith("."):
            archive.write(path, path.relative_to(source))
