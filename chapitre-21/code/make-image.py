# Draws a small PNG table (fictional figures) with Pillow, to try an image with a real model. Usage: python make-image.py out.png
import sys
from PIL import Image, ImageDraw, ImageFont
img = Image.new("RGB", (640, 220), "white")
d = ImageDraw.Draw(img)
try:
    font = ImageFont.truetype("arial.ttf", 22)
except OSError:
    font = ImageFont.load_default()
rows = [("Fonds fictif Horizon", "Frais annuels", "Risque"), ("Classe A", "0,80 %", "5 sur 7"), ("Classe B", "1,35 %", "4 sur 7"), ("Classe C", "0,45 %", "6 sur 7")]
for r, row in enumerate(rows):
    for c, text in enumerate(row):
        d.text((20 + c * 210, 20 + r * 45), text, fill="black", font=font)
img.save(sys.argv[1])
