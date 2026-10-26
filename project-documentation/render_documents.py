"""Generate Word/PDF from the audited Markdown, plus source-derived diagrams."""
from pathlib import Path
import re,textwrap,html,math,json
from PIL import Image as PILImage,ImageDraw,ImageFont
from docx import Document
from docx.shared import Inches,Pt,RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from reportlab.platypus import BaseDocTemplate,PageTemplate,Frame,Paragraph,Spacer,PageBreak,Table,TableStyle,Image,Preformatted
from reportlab.platypus.tableofcontents import TableOfContents
from reportlab.lib.styles import getSampleStyleSheet,ParagraphStyle
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

P=Path(__file__).resolve().parent
F=Path('C:/Windows/Fonts')
NAVY='#15243a'; TEAL='#087e8b'; PALE='#e8f3f4'; INK='#243448'
def pilfont(n,bold=False):return ImageFont.truetype(str(F/('arialbd.ttf' if bold else 'arial.ttf')),n)
def diagram(name,title,boxes,edges,footer):
    im=PILImage.new('RGB',(1800,1100),'white');d=ImageDraw.Draw(im)
    d.text((65,38),title,font=pilfont(43,True),fill=NAVY)
    for a,b,label in edges:
        x1,y1,w1,h1,_=boxes[a];x2,y2,w2,h2,_=boxes[b]
        sx,sy=x1+w1/2,y1+h1/2;ex,ey=x2+w2/2,y2+h2/2
        dx,dy=ex-sx,ey-sy
        scale1=min((w1/2)/abs(dx) if dx else 999,(h1/2)/abs(dy) if dy else 999)
        scale2=min((w2/2)/abs(dx) if dx else 999,(h2/2)/abs(dy) if dy else 999)
        sx+=dx*scale1;sy+=dy*scale1;ex-=dx*scale2;ey-=dy*scale2
        d.line((sx,sy,ex,ey),fill=TEAL,width=5)
        ang=math.atan2(ey-sy,ex-sx)
        d.polygon([(ex,ey),(ex-19*math.cos(ang-.4),ey-19*math.sin(ang-.4)),(ex-19*math.cos(ang+.4),ey-19*math.sin(ang+.4))],fill=TEAL)
        if label:
            lx,ly=(sx+ex)/2,(sy+ey)/2-31
            label_width=d.textlength(label,font=pilfont(21));lx-=label_width/2
            bb=d.textbbox((lx,ly),label,font=pilfont(21));d.rectangle((bb[0]-5,bb[1]-5,bb[2]+5,bb[3]+5),fill='white');d.text((lx,ly),label,font=pilfont(21),fill=INK)
    for x,y,w,h,labels in boxes:
        d.rounded_rectangle((x,y,x+w,y+h),radius=22,fill=PALE,outline=TEAL,width=3)
        for i,label in enumerate(labels):
            font=pilfont(27,i==0);bb=d.textbbox((0,0),label,font=font)
            d.text((x+(w-(bb[2]-bb[0]))/2,y+20+i*38),label,font=font,fill=NAVY)
    for i,line in enumerate(textwrap.wrap(footer,135)):d.text((65,994+i*32),line,font=pilfont(22),fill=INK)
    im.save(P/name)

diagram('architecture.png','Vilha: current architecture and trust boundaries',[
(65,170,460,150,['Browser / React SPA','Pages: vilha.in','Bearer token + API calls']),
(665,170,450,150,['Firebase Authentication','Email/password + Google','RS256 ID tokens']),
(65,455,460,170,['Cloudflare Worker / Hono','Auth, roles, validation','Property access + payments']),
(665,455,450,170,['Cloudflare D1','Metadata + credit ledgers','Current photo BLOB storage']),
(1260,170,460,170,['Cashfree Payment Gateway','Server orders + hosted SDK','Signed webhooks / status']),
(65,765,460,150,['Durable Object','RateLimiter','Selected routes, per IP']),
(665,765,450,150,['R2: future only','No current bucket binding','Partial legacy hooks']),
],[(0,1,'sign-in'),(0,2,'API'),(2,1,'verify JWKS'),(2,3,'SQL / BLOB'),(2,4,'server-to-server'),(2,5,'bucket limit')],
'SOURCE: apps/web/src/main.tsx; apps/api/src/index.ts; lib/security.ts; lib/cashfree.ts; wrangler.toml. Provider approvals and actual cloud settings were not re-queried in this audit.')
diagram('unlock-flow.png','Property unlock: independent grants, no owner/phone propagation',[
(55,170,480,150,['1. Browse / click locked media','Cover and facts remain visible','Prompt scrolls; no deduction']),
(665,170,480,150,['2. Explicit unlock button','Authenticated request','Server property cost or FREE']),
(665,455,480,170,['3. D1 grant / credit triggers','Unique user + property','Earliest-expiry lots consumed']),
(55,765,480,150,['4. Reload + refresh balance','Description, extra photos','Phone / WhatsApp available']),
(1260,765,480,150,['Admin lock / restore','Lock: no refund, extras hidden','Restore: zero charge']),
],[(0,1,'user confirms'),(1,2,'POST unlock'),(2,3,'success'),(2,4,'versioned grant')],
'Existing unlocked grant: no repeat charge. Paid credits expire independently; saved access persists unless locked or property/account unavailable. First published photo remains visible after an admin lock.')
diagram('database-relations.png','Principal database relationships (full dictionary in Appendix B)',[
(65,155,440,150,['users','firebase_uid','profile / role / status']),
(675,155,440,150,['properties','owner_uid -> users','state / facts / credit_cost']),
(1280,155,440,150,['property_images + data','property_id -> properties','metadata + image BLOB']),
(65,450,440,170,['payments / subscriptions','user + plan references','provider / validity snapshots']),
(675,450,440,170,['property_unlocks','user_uid + property_id','version / lock / spent']),
(1280,450,440,170,['favourites / enquiries','user + property links','saves / messages']),
(65,755,440,170,['credit_lots','user_uid / payment_id','remaining / expiry / revoke']),
(675,755,440,170,['spends / unlock events','grant composite reference','lot allocation + history']),
(1280,755,440,170,['account_deletions','UID tombstone','block / archive / anonymize']),
],[(0,1,'owns'),(1,2,'photos'),(0,3,'purchase'),(1,4,'grant'),(1,5,'activity'),(3,6,'credits'),(4,7,'history'),(6,7,'spends')],
'Diagram shows domain associations; not every drawn association is a declared foreign key. Exact composite keys, deletion behavior, legacy tables and un-enforced references are listed in the generated schema dictionary.')

(P/'architecture.mmd').write_text('''flowchart LR
Browser[React SPA / Cloudflare Pages] -->|Bearer API|Worker[Hono Worker]
Browser --> Firebase[Firebase Auth]
Worker -->|JWKS verify|Firebase
Worker --> D1[(D1 metadata and photo BLOBs)]
Worker --> Rate[Durable Object RateLimiter]
Worker <-->|orders, signed webhook, status| Cashfree[Cashfree]
Worker -. future private binding .-> R2[(R2 not configured)]
''',encoding='utf-8')

def blocks(source):
    lines=source.splitlines();i=0
    while i<len(lines):
        l=lines[i]
        if not l.strip():i+=1;continue
        if l.startswith('```'):
            kind=l[3:];i+=1;v=[]
            while i<len(lines) and not lines[i].startswith('```'):v.append(lines[i]);i+=1
            yield 'code',(kind,'\n'.join(v));i+=1;continue
        if l.startswith('|') and i+1<len(lines) and re.match(r'^\|[\s:|-]+\|$',lines[i+1]):
            rows=[]
            while i<len(lines) and lines[i].startswith('|'):
                if not re.match(r'^\|[\s:|-]+\|$',lines[i]):rows.append([x.strip() for x in lines[i].strip().strip('|').split('|')])
                i+=1
            yield 'table',rows;continue
        m=re.match(r'^(#{1,6}) (.*)',l)
        if m:yield 'heading',(len(m[1]),m[2]);i+=1;continue
        m=re.match(r'^!\[(.*?)\]\((.*?)\)$',l)
        if m:yield 'image',(m[1],m[2]);i+=1;continue
        if re.match(r'^[-*] ',l) or re.match(r'^\d+\. ',l):yield 'list',l;i+=1;continue
        para=[l];i+=1
        while i<len(lines) and lines[i].strip() and not re.match(r'^(#|\||```|!\[|[-*] |\d+\. )',lines[i]):para.append(lines[i]);i+=1
        yield 'paragraph',' '.join(para)

source=(P/'VILHA_COMPLETE_DOCUMENTATION.md').read_text(encoding='utf-8')
parsed=list(blocks(source))
def plain(s):return s.replace('**','').replace('`','')
def wrapcode(s,width=105):
    out=[]
    for line in s.splitlines():
        line=line.expandtabs(2)
        out.extend(textwrap.wrap(line,width=width,replace_whitespace=False,drop_whitespace=False,break_long_words=True,break_on_hyphens=False) or [''])
    return '\n'.join(out)

# Editable Word document with real heading styles, repeating table headers and page fields.
doc=Document();sec=doc.sections[0];sec.page_width=Inches(8.2677);sec.page_height=Inches(11.6929)
sec.top_margin=Inches(.72);sec.bottom_margin=Inches(.65);sec.left_margin=sec.right_margin=Inches(.7)
normal=doc.styles['Normal'];normal.font.name='Arial';normal.font.size=Pt(9.5);normal.paragraph_format.space_after=Pt(6)
for n,size in [('Title',30),('Heading 1',20),('Heading 2',14),('Heading 3',11),('Heading 4',10)]:
    st=doc.styles[n];st.font.name='Arial';st.font.size=Pt(size);st.font.color.rgb=RGBColor.from_string(NAVY[1:]);st.paragraph_format.keep_with_next=True
for n in ['Heading 1','Heading 2']:doc.styles[n].paragraph_format.space_before=Pt(16)
code=doc.styles.add_style('CodeBlock',1);code.font.name='Consolas';code.font.size=Pt(7.3);code.paragraph_format.space_after=Pt(4)
header=sec.header.paragraphs[0];header.text='VILHA  /  TECHNICAL SOURCE AUDIT';header.style='Caption'
foot=sec.footer.paragraphs[0];foot.text='26 October 2026  |  Confidential developer handover  |  '
fld=OxmlElement('w:fldSimple');fld.set(qn('w:instr'),'PAGE');foot._p.append(fld)
doc.core_properties.title='Vilha Complete Technical Documentation';doc.core_properties.subject='Source-verified architecture, features, database, Cashfree, security and R2 migration';doc.core_properties.author='Vilha project documentation'
doc.add_heading('VILHA',0);doc.add_paragraph('Complete technical documentation',style='Subtitle');doc.add_paragraph('26 October 2026 • Source audit and client/developer handover')
doc.add_paragraph('Current gateway: Cashfree\nCurrent image backend: D1\nAudit: 113 local tests passed; one intentionally skipped\nNo app source, production data or deployment changed.')
doc.add_heading('Reading map',1)
for kind,val in parsed:
    if kind=='heading' and val[0]==2:doc.add_paragraph(plain(val[1]),style='List Bullet')
doc.add_paragraph('Use Word’s Navigation pane to jump between headings. Appendices provide full evidence and implementation indexes.')
doc.add_page_break()
def shade(cell,fill):
    tcPr=cell._tc.get_or_add_tcPr();s=OxmlElement('w:shd');s.set(qn('w:fill'),fill);tcPr.append(s)
for kind,v in parsed:
    if kind=='heading':
        level,title=v
        if level==1 and title=='VILHA COMPLETE TECHNICAL DOCUMENTATION':continue
        doc.add_heading(plain(title),min(4,max(1,level-1)))
    elif kind=='paragraph':doc.add_paragraph(plain(v))
    elif kind=='list':doc.add_paragraph(plain(v))
    elif kind=='code':doc.add_paragraph(wrapcode(v[1]),style='CodeBlock')
    elif kind=='image':
        if (P/v[1]).exists():doc.add_picture(str(P/v[1]),width=Inches(6.7));doc.add_paragraph(v[0],style='Caption')
    elif kind=='table':
        n=max(len(r) for r in v);t=doc.add_table(rows=0,cols=n);t.style='Light Shading Accent 1'
        for ri,row in enumerate(v):
            cells=t.add_row().cells
            for j in range(n):
                cells[j].text=plain(row[j] if j<len(row) else '')
                for p in cells[j].paragraphs:
                    p.paragraph_format.space_after=Pt(3)
                    for run in p.runs:run.font.size=Pt(8)
                if ri==0:
                    shade(cells[j],TEAL[1:])
                    for run in cells[j].paragraphs[0].runs:run.bold=True;run.font.color.rgb=RGBColor(255,255,255)
            if ri==0:
                repeat=OxmlElement('w:tblHeader');t.rows[0]._tr.get_or_add_trPr().append(repeat)
        doc.add_paragraph('')
doc.save(P/'VILHA_COMPLETE_DOCUMENTATION.docx')

# Standalone PDF. Embedded fonts, navigable bookmarks and generated page-numbered TOC.
for name,file in [('Body','arial.ttf'),('BodyBold','arialbd.ttf'),('Mono','consola.ttf')]:pdfmetrics.registerFont(TTFont(name,str(F/file)))
pdfmetrics.registerFontFamily('Body',normal='Body',bold='BodyBold',italic='Body',boldItalic='BodyBold')
styles=getSampleStyleSheet()
styles.add(ParagraphStyle('AuditBody',fontName='Body',fontSize=9,leading=12.5,textColor=colors.HexColor(INK),spaceAfter=6,splitLongWords=True))
styles.add(ParagraphStyle('AuditCell',parent=styles['AuditBody'],fontSize=7.1,leading=9.3,spaceAfter=0,wordWrap='CJK'))
styles.add(ParagraphStyle('AuditCellHead',parent=styles['AuditCell'],fontName='BodyBold',textColor=colors.white))
styles.add(ParagraphStyle('Caption',fontName='Body',fontSize=8,leading=11,textColor=colors.HexColor(INK),spaceAfter=9))
for level,size in [(1,21),(2,15),(3,11.5),(4,10)]:styles.add(ParagraphStyle('AuditH'+str(level),fontName='BodyBold',fontSize=size,leading=size*1.25,spaceBefore=14 if level<3 else 10,spaceAfter=7,textColor=colors.HexColor(NAVY),keepWithNext=True,splitLongWords=True))
styles.add(ParagraphStyle('AuditCode',fontName='Mono',fontSize=7.2,leading=9.3,backColor=colors.HexColor('#f1f4f7'),spaceBefore=3,spaceAfter=7,borderPadding=5))
def markup(s):
    s=html.escape(s)
    s=re.sub(r'\*\*(.*?)\*\*',r'<b>\1</b>',s)
    s=s.replace('`','')
    return s
class AuditPDF(BaseDocTemplate):
    def __init__(self,path):
        super().__init__(str(path),pagesize=A4,rightMargin=49,leftMargin=49,topMargin=52,bottomMargin=45,title='Vilha Complete Technical Documentation',author='Vilha project documentation')
        frame=Frame(self.leftMargin,self.bottomMargin,self.width,self.height,id='normal',leftPadding=0,rightPadding=0,topPadding=0,bottomPadding=0)
        self.addPageTemplates(PageTemplate(id='audit',frames=frame,onPage=self.page_chrome))
    def page_chrome(self,c,d):
        c.saveState();w,h=A4;c.setStrokeColor(colors.HexColor('#dbe5ec'));c.line(49,h-32,w-49,h-32)
        c.setFont('Body',8);c.setFillColor(colors.HexColor(INK));c.drawString(49,h-25,'VILHA  /  Technical source audit  /  26 October 2026')
        c.drawString(49,24,'Confidential developer handover • Source evidence and future design are labeled')
        c.drawRightString(w-49,24,str(d.page));c.restoreState()
    def afterFlowable(self,f):
        if isinstance(f,Paragraph) and getattr(f,'audit_heading',None):
            key,title=f.audit_heading;self.canv.bookmarkPage(key);self.canv.addOutlineEntry(title,key,level=0)
            self.notify('TOCEntry',(0,title,self.page,key))
pdf=AuditPDF(P/'VILHA_COMPLETE_DOCUMENTATION.pdf');story=[]
story.append(Spacer(1,90));story.append(Paragraph('VILHA',styles['AuditH1']));story.append(Paragraph('Complete technical documentation',styles['AuditH1']));story.append(Spacer(1,18))
for s in ['26 October 2026 • Source audit and developer handover','Current gateway: Cashfree. Current image bytes: D1.','113 safe local tests passed; one live-provider test deliberately skipped.','No application source, production data or deployment changed.','Includes full schema, route/query/function indexes, historical evidence, security action register and future private R2 migration plan.']:
    story.append(Paragraph(s,styles['AuditBody']))
story.append(PageBreak());story.append(Paragraph('Contents',styles['AuditH1']))
toc=TableOfContents();toc.levelStyles=[ParagraphStyle('TOCLevel',fontName='Body',fontSize=9,leading=14,spaceBefore=3,leftIndent=0,firstLineIndent=0)];story.extend([toc,PageBreak()])
heading_id=0
for kind,v in parsed:
    if kind=='heading':
        lev,title=v
        if lev==1 and title=='VILHA COMPLETE TECHNICAL DOCUMENTATION':continue
        lev=min(4,max(1,lev-1));p=Paragraph(markup(title),styles['AuditH'+str(lev)])
        if v[0]==2:
            heading_id+=1;p.audit_heading=('section-'+str(heading_id),plain(title))
        story.append(p)
    elif kind in ['paragraph','list']:story.append(Paragraph(markup(v),styles['AuditBody']))
    elif kind=='code':
        # Each block may split over pages; wrap long SQL/path lines rather than clipping them.
        story.append(Preformatted(wrapcode(v[1],110),styles['AuditCode']))
    elif kind=='image':
        fp=P/v[1]
        if fp.exists():
            im=PILImage.open(fp);width=pdf.width;story.append(Image(str(fp),width=width,height=width*im.height/im.width));story.append(Paragraph(markup(v[0]),styles['Caption']))
    elif kind=='table':
        n=max(len(row) for row in v)
        if n==3:weights=[.24,.44,.32]
        elif n==5:weights=[.24,.13,.24,.13,.26]
        elif n==2:weights=[.31,.69]
        elif n==4:weights=[.23,.18,.26,.33]
        else:weights=[1/n]*n
        data=[[Paragraph(markup(row[j] if j<len(row) else ''),styles['AuditCellHead' if i==0 else 'AuditCell']) for j in range(n)] for i,row in enumerate(v)]
        t=Table(data,colWidths=[pdf.width*w for w in weights],repeatRows=1,hAlign='LEFT')
        t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor(TEAL)),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,colors.HexColor('#f1f5f8')]),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),5),('RIGHTPADDING',(0,0),(-1,-1),5),('TOPPADDING',(0,0),(-1,-1),5),('BOTTOMPADDING',(0,0),(-1,-1),5),('LINEBELOW',(0,0),(-1,0),.5,colors.white)]))
        story.extend([t,Spacer(1,7)])
pdf.multiBuild(story)
print('Generated Word and PDF; blocks:',len(parsed))
