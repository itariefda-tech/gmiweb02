from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[1]
PHOTO_PATH = ROOT / "public" / "assets" / "images" / "hero" / "tentang-kami-hero.jpg"
LOGO_PATH = ROOT / "public" / "assets" / "images" / "logo" / "gmi-logo-footer.png"
OUTPUT_PATH = ROOT / "output" / "pdf" / "company-profile-cover.pdf"

PAGE_W, PAGE_H = A4
NAVY = HexColor("#061e43")
BLUE = HexColor("#123d78")
RED = HexColor("#c52227")
MUTED = HexColor("#dbe8f8")


def register_fonts() -> tuple[str, str]:
    regular_path = Path("C:/Windows/Fonts/segoeui.ttf")
    bold_path = Path("C:/Windows/Fonts/segoeuib.ttf")
    if regular_path.exists() and bold_path.exists():
        pdfmetrics.registerFont(TTFont("GMI-Regular", str(regular_path)))
        pdfmetrics.registerFont(TTFont("GMI-Bold", str(bold_path)))
        return "GMI-Regular", "GMI-Bold"
    return "Helvetica", "Helvetica-Bold"


def cover_image(width: int, height: int) -> Image.Image:
    image = Image.open(PHOTO_PATH).convert("RGB")
    source_ratio = image.width / image.height
    target_ratio = width / height

    if source_ratio > target_ratio:
        crop_width = round(image.height * target_ratio)
        left = max(0, (image.width - crop_width) // 2)
        image = image.crop((left, 0, left + crop_width, image.height))
    else:
        crop_height = round(image.width / target_ratio)
        top = max(0, (image.height - crop_height) // 2)
        image = image.crop((0, top, image.width, top + crop_height))

    image = image.resize((width, height), Image.Resampling.LANCZOS)
    rgba = image.convert("RGBA")

    # Navy tint keeps the cover aligned with the website while preserving the team photo.
    tint = Image.new("RGBA", (width, height), (6, 30, 67, 48))
    rgba = Image.alpha_composite(rgba, tint)

    # Darken the lower area for reliable white typography, with a smooth transition.
    gradient = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(gradient)
    for y in range(height):
        progress = max(0.0, min(1.0, (y / height - 0.38) / 0.62))
        alpha = round(35 + 170 * progress)
        draw.line((0, y, width, y), fill=(6, 30, 67, alpha))
    return Image.alpha_composite(rgba, gradient)


def emblem_image() -> Image.Image:
    """Return the official mark-only logo for a subtle left-chest placement."""
    logo = Image.open(LOGO_PATH).convert("RGBA")
    mark = logo.crop((0, 0, logo.width, round(logo.height * 0.68)))
    bbox = mark.getchannel("A").getbbox()
    if bbox:
        mark = mark.crop(bbox)
    return mark


def draw_emblem(document: canvas.Canvas, emblem: Image.Image, x: float, y: float, width: float) -> None:
    height = width * emblem.height / emblem.width
    document.drawImage(
        ImageReader(emblem),
        x,
        y,
        width=width,
        height=height,
        preserveAspectRatio=True,
        mask="auto",
    )


def draw_cover(pdf_path: Path) -> None:
    regular, bold = register_fonts()
    pdf_path.parent.mkdir(parents=True, exist_ok=True)

    raster_width = 1500
    raster_height = round(raster_width * PAGE_H / PAGE_W)
    background = cover_image(raster_width, raster_height)
    emblem = emblem_image()

    document = canvas.Canvas(str(pdf_path), pagesize=A4, pageCompression=1)
    document.setTitle("Company Profile - PT Grup Mitra Indonesia")
    document.setAuthor("PT Grup Mitra Indonesia")
    document.drawImage(ImageReader(background), 0, 0, width=PAGE_W, height=PAGE_H, mask="auto")

    # Official mark-only emblem on visible garment panels.
    # The placements are intentionally small and aligned to the left-chest areas.
    draw_emblem(document, emblem, 225, 455, 31)
    draw_emblem(document, emblem, 526, 470, 32)

    # Top brand lockup.
    logo_width = 145
    logo_height = logo_width * 80 / 280
    document.drawImage(
        str(LOGO_PATH),
        48,
        PAGE_H - 92,
        width=logo_width,
        height=logo_height,
        preserveAspectRatio=True,
        mask="auto",
    )
    document.setFont(bold, 7.5)
    document.setFillColor(MUTED)
    document.drawRightString(PAGE_W - 48, PAGE_H - 62, "PROFIL PERUSAHAAN")
    document.setStrokeColor(RED)
    document.setLineWidth(2.2)
    document.line(PAGE_W - 118, PAGE_H - 77, PAGE_W - 48, PAGE_H - 77)

    # Editorial title block.
    left = 48
    title_y = 272
    document.setFillColor(RED)
    document.rect(left, title_y + 84, 38, 5, stroke=0, fill=1)

    document.setFillColor(white)
    document.setFont(bold, 35)
    document.drawString(left, title_y + 34, "COMPANY")
    document.drawString(left, title_y - 7, "PROFILE")

    document.setFillColor(MUTED)
    document.setFont(bold, 10.5)
    document.drawString(left, title_y - 42, "PT GRUP MITRA INDONESIA")

    document.setStrokeColor(RED)
    document.setLineWidth(1)
    document.line(left, title_y - 63, left + 92, title_y - 63)

    document.setFillColor(white)
    document.setFont(bold, 15)
    document.drawString(left, title_y - 92, "Bertumbuh Bersama Sejak 2009")

    document.setFillColor(MUTED)
    document.setFont(regular, 9.5)
    description = (
        "Mitra layanan profesional untuk kebutuhan tenaga kerja, pengamanan, "
        "konsultasi, investigasi, dan dukungan litigasi."
    )
    words = description.split()
    lines: list[str] = []
    line = ""
    for word in words:
        candidate = f"{line} {word}".strip()
        if pdfmetrics.stringWidth(candidate, regular, 9.5) <= 370:
            line = candidate
        else:
            lines.append(line)
            line = word
    if line:
        lines.append(line)
    for index, text in enumerate(lines):
        document.drawString(left, title_y - 113 - index * 14, text)

    # Bottom document metadata, kept quiet so the brand and photo lead.
    document.setFillColor(MUTED)
    document.setFont(regular, 7.5)
    document.drawString(48, 28, "www.groupmitraindonesia.co.id")
    document.drawRightString(PAGE_W - 48, 28, "2026")
    document.setStrokeColor(BLUE)
    document.setLineWidth(0.7)
    document.line(48, 47, PAGE_W - 48, 47)

    document.showPage()
    document.save()


if __name__ == "__main__":
    draw_cover(OUTPUT_PATH)
    print(OUTPUT_PATH)
