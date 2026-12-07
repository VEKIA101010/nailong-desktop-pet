#!/usr/bin/env python3
import sys
from PIL import Image, ImageDraw, ImageFilter


def main():
    sheet_path, out_path = sys.argv[1], sys.argv[2]
    sheet = Image.open(sheet_path).convert("RGBA")
    frame = sheet.crop((0, 0, 192, 208))
    bbox = frame.getbbox()
    if bbox:
        frame = frame.crop(bbox)

    size = 1024
    top = (255, 247, 214)
    bottom = (255, 201, 78)
    content = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(content)
    for y in range(size):
        t = y / (size - 1)
        color = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)) + (255,)
        draw.line([(0, y), (size, y)], fill=color)

    gloss = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(gloss).ellipse([80, 40, 780, 520], fill=(255, 255, 255, 80))
    gloss = gloss.filter(ImageFilter.GaussianBlur(90))
    content.alpha_composite(gloss)

    target_h = 720
    scale = target_h / frame.height
    pet = frame.resize((int(frame.width * scale), target_h), Image.LANCZOS)
    px = (size - pet.width) // 2
    py = 900 - pet.height

    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    sw = int(pet.width * 0.9)
    sx = (size - sw) // 2
    ImageDraw.Draw(shadow).ellipse([sx, py + pet.height - 46, sx + sw, py + pet.height + 8], fill=(130, 88, 10, 90))
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    content.alpha_composite(shadow)
    content.alpha_composite(pet, (px, py))

    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([64, 64, 960, 960], radius=208, fill=255)
    content.putalpha(mask)

    content.save(out_path)
    print("icon saved", out_path, content.size)


if __name__ == "__main__":
    main()
