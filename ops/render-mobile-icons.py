"""Render the common mobile icons at four physical pixels per design point."""
from pathlib import Path

from PySide6.QtCore import QByteArray, Qt
from PySide6.QtGui import QImage, QPainter
from PySide6.QtSvg import QSvgRenderer

PATHS = {
    "chat": "M7 4h10a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-6l-5 3v-3.2A4 4 0 0 1 3 14V8a4 4 0 0 1 4-4Z",
    "photos": "M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z M3.7 17l4.6-4.8 3 2.7 4.1-4.7 5.4 5.7 M8 8.3h.1",
    "home": "M2.8 11.1 12 3.4l9.2 7.7 M5.3 9.4v9.7q0 1.5 1.5 1.5h10.4q1.5 0 1.5-1.5V9.4 M9.5 20.3v-6.4h5v6.4",
    "settings": "M10 3h4l.6 2.3 1.8 1.1 2.3-.8 2 3.5-1.7 1.8v2.2l1.7 1.8-2 3.5-2.3-.8-1.8 1.1L14 21h-4l-.6-2.3-1.8-1.1-2.3.8-2-3.5L5 13.1v-2.2L3.3 9.1l2-3.5 2.3.8 1.8-1.1Z M12 9a3 3 0 1 1 0 6 3 3 0 1 1 0-6Z",
    "location": "M19.5 10.2c0 5.3-7.5 11-7.5 11s-7.5-5.7-7.5-11a7.5 7.5 0 1 1 15 0Z M12 7.7a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 1 1 0-5.2Z",
    "heart": "M12 20.4l-1.2-.95C6 15.65 2.8 12.8 2.8 8.9c0-3.25 2.5-5.3 5.25-5.3 1.9 0 3.2.9 3.95 2.05.8-1.15 2.05-2.05 4-2.05 2.75 0 5.2 2.05 5.2 5.3 0 3.9-3.2 6.75-8.05 10.55Z",
    "mic": "M8.8 6.5a3.2 3.2 0 0 1 6.4 0v5a3.2 3.2 0 0 1-6.4 0Z M5.4 10.7v.8a6.6 6.6 0 0 0 13.2 0v-.8 M12 18.2V21 M8.8 21h6.4",
    "keyboard_down": "M4.5 3.7h15A1.8 1.8 0 0 1 21.3 5.5v7.2a1.8 1.8 0 0 1-1.8 1.8h-15a1.8 1.8 0 0 1-1.8-1.8V5.5a1.8 1.8 0 0 1 1.8-1.8Z M6.4 7.2h.1m3.55 0h.1m3.55 0h.1m3.55 0h.1 M8 11h8 M8.2 17.4 12 21l3.8-3.6",
    "camera": "M3 8.5q0-2 2-2h3l1.6-2.4h4.8L16 6.5h3q2 0 2 2v9q0 2-2 2H5q-2 0-2-2Z M12 9a3.5 3.5 0 1 1 0 7 3.5 3.5 0 1 1 0-7Z",
    "send": "m3 10.4 17.7-7.1-6.8 17.5-2.8-7.6-8.1-2.8Z M11.1 13.2l5-5",
    "check": "m4.5 12.5 5 5 10-11",
    "bell": "M5 15.4c1.1-1.2 1.5-2.8 1.5-4.5V9a5.5 5.5 0 0 1 11 0v1.9c0 1.7.4 3.3 1.5 4.5l1 1.5H4Z M10 20a2.4 2.4 0 0 0 4 0",
    "close": "M6 6l12 12 M18 6 6 18",
    "plus": "M12 4.5v15 M4.5 12h15",
    "more": "M4.7 12h.15m7 0H12m7.1 0h.15",
    "play": "M7.2 3.9 20 12 7.2 20.1Z",
}

if __name__ == "__main__":
    dest = Path(__file__).resolve().parents[1] / "shared" / "icons"
    dest.mkdir(parents=True, exist_ok=True)
    for name, path in PATHS.items():
        width = 3 if name == "more" else 1.85
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="{path}" fill="none" stroke="black" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/></svg>'
        image = QImage(384, 384, QImage.Format.Format_ARGB32_Premultiplied)
        image.fill(Qt.GlobalColor.transparent)
        painter = QPainter(image)
        QSvgRenderer(QByteArray(svg.encode())).render(painter)
        painter.end()
        icon = image.scaledToWidth(96, Qt.TransformationMode.SmoothTransformation)
        if not icon.save(str(dest / f"hn_{name}.png")):
            raise OSError(f"Could not save {name}")
