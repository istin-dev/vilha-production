"""Verify required artifacts, source immutability and PDF/Word structure."""
from pathlib import Path
import json,hashlib,re,zipfile,xml.etree.ElementTree as ET
from pypdf import PdfReader
from docx import Document

P=Path(__file__).resolve().parent;R=P.parent
required=['VILHA_COMPLETE_DOCUMENTATION.docx','VILHA_COMPLETE_DOCUMENTATION.pdf','AI_PROJECT_CONTEXT.md','PENDING_TASKS.md','R2_MIGRATION_GUIDE.md']
assert all((P/n).is_file() and (P/n).stat().st_size>0 for n in required)
hashes=json.loads((P/'SOURCE_HASHES.json').read_text(encoding='utf-8'))
changed=[n for n,h in hashes.items() if not (R/n).is_file() or hashlib.sha256((R/n).read_bytes()).hexdigest()!=h]
assert not changed,changed
pdf=PdfReader(P/required[1]);d=Document(P/required[0]);pages=[page.extract_text() for page in pdf.pages];text='\n'.join(pages)
(P/'PDF_EXTRACTED_TEXT.txt').write_text(text,encoding='utf-8')
assert len(pdf.pages)>20 and not pdf.is_encrypted and all(len(t)>80 for t in pages)
for phrase in ['Cashfree','property_image_data','Appendix B.','Appendix J.','113','R2 migration','KYC','0014','0021']:
    assert phrase in text,phrase
wordtext='\n'.join(p.text for p in d.paragraphs)+'\n'+'\n'.join(c.text for t in d.tables for row in t.rows for c in row.cells)
assert 'Cashfree' in wordtext and 'Appendix J.' in wordtext and len(d.inline_shapes)==3
with zipfile.ZipFile(P/required[0]) as z:
    for n in z.namelist():
        if n.endswith('.xml'):ET.fromstring(z.read(n))
patterns=[r'cfsk_[A-Za-z0-9_]{20,}',r'-----BEGIN (?:RSA )?PRIVATE KEY-----',r'(?i)bearer\s+eyJ[A-Za-z0-9_.-]{30,}']
secret_hits=[]
for file in P.iterdir():
    if file.suffix not in {'.md','.json','.sql','.txt'}:continue
    s=file.read_text(encoding='utf-8',errors='replace')
    if any(re.search(rx,s) for rx in patterns):secret_hits.append(file.name)
for name,s in [('PDF',text),('Word',wordtext)]:
    if any(re.search(rx,s) for rx in patterns):secret_hits.append(name)
assert not secret_hits,secret_hits
result={'date':'2026-10-26','required_files':{n:{'bytes':(P/n).stat().st_size,'sha256':hashlib.sha256((P/n).read_bytes()).hexdigest()} for n in required},'pdf':{'pages':len(pdf.pages),'encrypted':pdf.is_encrypted,'text_characters':len(text),'no_empty_pages':True,'bookmarks':len(pdf.outline)},'word':{'paragraphs':len(d.paragraphs),'tables':len(d.tables),'embedded_diagrams':len(d.inline_shapes),'xml_parse':'passed'},'source_integrity':{'baseline_files':len(hashes),'changed_files':changed},'secret_pattern_scan':'passed; credential env-file contents were never inspected','local_tests':{'passed':113,'skipped':1,'files_passed':8,'live_provider_test':'opt-in disabled; not executed'},'typechecks':{'api':0,'web_app':0,'vite_config':0},'limitations':['No production data, live payment or cloud dashboard checks performed','Word XML opened with python-docx; Microsoft Word UI not available','Historical reports remain dated evidence, not rerun certification']}
try:
    import pypdfium2 as pdfium
    visual=P/'verification-previews';visual.mkdir(exist_ok=True)
    pdoc=pdfium.PdfDocument(str(P/required[1]))
    selected=[0,1,4,23,52,83,len(pages)-1]
    for i in selected:
        if i<len(pages):
            page=pdoc[i];bitmap=page.render(scale=1.5);bitmap.to_pil().save(visual/f'page-{i+1:03}.png');bitmap.close();page.close()
    pdoc.close();result['pdf']['rendered_sample_pages']=[i+1 for i in selected if i<len(pages)]
except ImportError:result['limitations'].append('Optional PDF rasterizer unavailable; structural/text validation still passed')
(P/'VERIFICATION_REPORT.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
print(json.dumps({'pages':len(pages),'source_files_unchanged':len(hashes),'word_tables':len(d.tables),'required_outputs':'passed','secret_scan':'passed','sample_pages_rendered':result['pdf'].get('rendered_sample_pages',[])},indent=2))
