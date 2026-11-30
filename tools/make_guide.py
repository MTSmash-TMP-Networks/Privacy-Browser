"""Render the German one-page guide with ReportLab and the Open Sans typeface."""
import argparse
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph
from reportlab.lib.utils import ImageReader
from PIL import Image
from io import BytesIO

root=Path(__file__).resolve().parents[1]
cli=argparse.ArgumentParser(description=__doc__)
cli.add_argument('output',type=Path)
cli.add_argument('--font-dir',type=Path,default=Path('/usr/share/fonts/truetype/open-sans'))
args=cli.parse_args()
path=args.output
for name,f in [('OS','OpenSans-Regular.ttf'),('OSB','OpenSans-Semibold.ttf')]:
    pdfmetrics.registerFont(TTFont(name,str(args.font_dir/f)))
pdfmetrics.registerFontFamily('OS',normal='OS',bold='OSB')
W,H=A4
c=canvas.Canvas(str(path),pagesize=A4,invariant=1,pageCompression=1)
c.setTitle('Privacy Browser 0.6.10 – Kurzanleitung');c.setAuthor('Privacy Browser')
ink='#171724';muted='#45495b';blue='#174a97';light='#e0e4ed'
def label(x,top,s,size=9,colour=ink,font='OS'):
    c.setFillColor(HexColor(colour));c.setFont(font,size);c.drawString(x,H-top,s)
def para(x,top,width,s,size=10.1,leading=15.1,color=muted):
    style=ParagraphStyle('body',fontName='OS',fontSize=size,leading=leading,textColor=HexColor(color))
    p=Paragraph(s,style);_,h=p.wrap(width,1000);p.drawOn(c,x,H-top-h);return top+h
def rule(top):c.setStrokeColor(HexColor(light));c.setLineWidth(.65);c.line(43,H-top,W-43,H-top)
c.setFillColor(HexColor(blue));c.rect(0,H-7,W,7,fill=1,stroke=0)
label(43,45,'KURZANLEITUNG',8.8,blue,'OSB')
c.setFont('OS',8.8);c.setFillColor(HexColor(muted));c.drawRightString(W-43,H-45,'28. November 2026')
label(42,88,'Privacy Browser 0.6.10',32,ink,'OSB')
para(44,105,W-88,'Videos von Instagram und Facebook auf dem eigenen Gerät speichern.',11.4,16)
rule(138)
label(43,166,'Ein Reel oder Video als MP4 speichern',17.3,ink,'OSB')
rows=[
('Beitrag öffnen','Öffne ein Instagram-Reel, einen Videobeitrag oder ein Facebook-Video. Im Feed klicke auf den Beitrag, wenn mehrere Clips angezeigt werden. Bei einem anmeldepflichtigen Beitrag melde dich in diesem Browser an.'),
('Video finden','Klicke auf den Downloadpfeil rechts in der Symbolleiste. Erscheint der Clip noch nicht, spiele ihn auf der Seite kurz ab und suche in der Videoliste erneut.'),
('MP4 speichern','Wähle „Instagram – …“ oder „Facebook – …“, klicke auf „Herunterladen“ und wähle die Zieldatei. Bild und vorhandener Ton landen in derselben MP4. Lass den Tab bis zum Abschluss auf diesem Beitrag.')]
top=185
for title,desc in rows:
    label(44,top+10,title,10.3,ink,'OSB');end=para(155,top,W-199,desc)
    top=end+15;rule(top-6)
top+=14
left=43;width=W-86
c.setFillColor(HexColor('#f0f4fb'));c.roundRect(left,H-top-154,width,154,9,fill=1,stroke=0)
label(left+16,top+29,'Wenn nur der Player zur Verfügung steht',15,ink,'OSB')
p=para(left+16,top+42,width-32,'<b>Wiedergabe speichern.</b> Steht „gesamter Clip in Echtzeit“ beim WebM-Eintrag, zeichnet der Browser den Clip ab dem Anfang bis zum Ende auf. Die Aufnahme dauert so lange wie das Video. Anschließend kehrt der Player zur vorherigen Position zurück.',10,14.5)
p=para(left+16,p+8,width-32,'Steht dort „ab aktueller Position“, beginnt die Aufnahme an dieser Stelle. Bei einer abgelaufenen Quelle lade den Beitrag neu. Der Hinweis „Geschützter Inhalt“ kennzeichnet gesperrte Inhalte.',10,14.5)
top+=184
label(43,top,'Installation und Prüfstand',16,ink,'OSB')
p=para(44,top+14,W-89,'Windows x64 verwendet das EXE-Setup. Auf dem Mac wähle das PKG passend zu deinem Chip. Linux Mint, Ubuntu und Debian auf AMD64 verwenden das DEB.',10,14.4)
p=para(44,p+8,W-89,'Die Downloadprüfung lief unter Linux mit lokal bereitgestellten Plattformformaten und echten Videodateien. Ein Live-Download bei Meta und native Läufe unter Windows und macOS stehen aus. Die Installer sind unsigniert.',10,14.4)
assert p<H-48,('page overflow',p)
rule(H-40);label(43,H-23,'Architektur, Build-Anleitung und Prüfbericht stehen im Quellcode unter docs/.',8.5,muted)
c.save()
