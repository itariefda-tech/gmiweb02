from __future__ import annotations

from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps
from reportlab.lib.colors import HexColor, white
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = ROOT / "output" / "pdf"
COVER_PATH = OUTPUT_DIR / "Cover-cp.jpeg"
OUTPUT_PATH = OUTPUT_DIR / "company-profile-gmi.pdf"
LOGO_PATH = ROOT / "public" / "assets" / "images" / "logo" / "gmi-logo-footer.png"

PAGE_W = 540
PAGE_H = 720

NAVY = HexColor("#061e43")
BLUE = HexColor("#123d78")
RED = HexColor("#c52227")
INK = HexColor("#102a4c")
MUTED = HexColor("#536b86")
SURFACE = HexColor("#f4f8fc")
BORDER = HexColor("#dbe7f2")


def register_fonts() -> tuple[str, str]:
    regular_path = Path("C:/Windows/Fonts/segoeui.ttf")
    bold_path = Path("C:/Windows/Fonts/segoeuib.ttf")
    if regular_path.exists() and bold_path.exists():
        pdfmetrics.registerFont(TTFont("GMI-Regular", str(regular_path)))
        pdfmetrics.registerFont(TTFont("GMI-Bold", str(bold_path)))
        return "GMI-Regular", "GMI-Bold"
    return "Helvetica", "Helvetica-Bold"


def fit_image(path: Path, width: int, height: int) -> BytesIO:
    image = Image.open(path).convert("RGB")
    image = ImageOps.fit(image, (width, height), method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))
    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=88, optimize=True)
    buffer.seek(0)
    return buffer


def wrap_lines(text: str, font: str, size: float, max_width: float) -> list[str]:
    lines: list[str] = []
    current = ""
    for word in text.split():
        candidate = f"{current} {word}".strip()
        if not current or pdfmetrics.stringWidth(candidate, font, size) <= max_width:
            current = candidate
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def draw_card(
    document: canvas.Canvas,
    regular: str,
    bold: str,
    x: float,
    y: float,
    width: float,
    height: float,
    number: str,
    title: str,
    description: str,
    image_path: Path,
) -> None:
    document.setFillColor(white)
    document.setStrokeColor(BORDER)
    document.setLineWidth(0.8)
    document.roundRect(x, y, width, height, 11, stroke=1, fill=1)

    image_height = 98
    image = fit_image(image_path, 900, 392)
    document.drawImage(
        ImageReader(image),
        x,
        y + height - image_height,
        width=width,
        height=image_height,
        preserveAspectRatio=False,
    )

    document.setFillColor(RED)
    document.rect(x, y + height - image_height - 4, width, 4, stroke=0, fill=1)

    text_x = x + 14
    document.setFillColor(RED)
    document.setFont(bold, 7.2)
    document.drawString(text_x, y + height - image_height - 20, f"{number}  /  LAYANAN GMI")

    document.setFillColor(INK)
    document.setFont(bold, 12.2)
    document.drawString(text_x, y + height - image_height - 40, title)

    document.setFillColor(MUTED)
    document.setFont(regular, 8.1)
    lines = wrap_lines(description, regular, 8.1, width - 28)
    for index, line in enumerate(lines[:3]):
        document.drawString(text_x, y + height - image_height - 58 - index * 11, line)


def generate() -> None:
    regular, bold = register_fonts()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    if not COVER_PATH.exists():
        raise FileNotFoundError(f"Cover not found: {COVER_PATH}")

    document = canvas.Canvas(str(OUTPUT_PATH), pagesize=(PAGE_W, PAGE_H), pageCompression=1)
    document.setTitle("Company Profile - Grup Mitra Indonesia")
    document.setAuthor("PT Grup Mitra Indonesia")

    # Page 1: preserve the supplied cover artwork at its native 3:4 ratio.
    cover = Image.open(COVER_PATH).convert("RGB")
    document.drawImage(ImageReader(cover), 0, 0, width=PAGE_W, height=PAGE_H, preserveAspectRatio=False)
    document.showPage()

    # Page 2: service overview using the same GMI navy/red visual system.
    document.setFillColor(SURFACE)
    document.rect(0, 0, PAGE_W, PAGE_H, stroke=0, fill=1)

    header_height = 180
    document.setFillColor(NAVY)
    document.rect(0, PAGE_H - header_height, PAGE_W, header_height, stroke=0, fill=1)

    logo = Image.open(LOGO_PATH).convert("RGBA")
    document.drawImage(ImageReader(logo), 36, PAGE_H - 82, width=112, height=67, mask="auto")

    document.setFillColor(RED)
    document.rect(36, PAGE_H - 112, 43, 4, stroke=0, fill=1)
    document.setFillColor(white)
    document.setFont(bold, 29)
    document.drawString(36, PAGE_H - 145, "LAYANAN KAMI")

    document.setFillColor(HexColor("#d4e3f3"))
    document.setFont(regular, 9.4)
    intro = "Solusi terintegrasi untuk mendukung kebutuhan operasional, keamanan, dan pertumbuhan bisnis."
    intro_lines = wrap_lines(intro, regular, 9.4, 380)
    for index, line in enumerate(intro_lines):
        document.drawString(36, PAGE_H - 163 - index * 13, line)

    card_width = 225
    card_height = 213
    left_x = 36
    right_x = PAGE_W - 36 - card_width
    top_y = 296
    bottom_y = 65
    services = [
        ("01", "Manpower Outsourcing", "Tenaga kerja kompeten, rekrutmen terstruktur, dan pengelolaan operasional berkelanjutan.", ROOT / "public" / "assets" / "images" / "services" / "manpower-hero-utama.jpg"),
        ("02", "Security Services", "Solusi pengamanan terintegrasi untuk melindungi individu, aset, dan kelancaran operasional.", ROOT / "public" / "assets" / "images" / "services" / "security-hero-utama.png"),
        ("03", "Corporate Investigation", "Penelusuran fakta yang cermat, terarah, dan menjaga kerahasiaan proses.", ROOT / "public" / "assets" / "images" / "services" / "corporate-hero-utama.png"),
        ("04", "Litigation Support", "Dukungan administratif dan operasional yang tertata di setiap tahap perkara.", ROOT / "public" / "assets" / "images" / "services" / "litigation-hero-utama.jpg"),
    ]

    draw_card(document, regular, bold, left_x, top_y, card_width, card_height, *services[0])
    draw_card(document, regular, bold, right_x, top_y, card_width, card_height, *services[1])
    draw_card(document, regular, bold, left_x, bottom_y, card_width, card_height, *services[2])
    draw_card(document, regular, bold, right_x, bottom_y, card_width, card_height, *services[3])

    document.setStrokeColor(BLUE)
    document.setLineWidth(0.8)
    document.line(36, 31, PAGE_W - 36, 31)
    document.setFillColor(MUTED)
    document.setFont(regular, 7.4)
    document.drawString(36, 16, "www.groupmitraindonesia.co.id")
    document.drawRightString(PAGE_W - 36, 16, "02  |  COMPANY PROFILE")

    document.showPage()
    document.save()
    print(OUTPUT_PATH)


if __name__ == "__main__":
    generate()
