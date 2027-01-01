from playwright.sync_api import sync_playwright
from pathlib import Path
import subprocess, os, fitz, urllib.request, hashlib
from urllib.error import HTTPError
srv=subprocess.Popen(['node','checks/library-preview.mjs'],stdout=subprocess.PIPE,text=True)
try:
 for line in srv.stdout:
  print(line.strip())
  if line.startswith('READY '):port=int(line.split()[1]);break
 base='http://127.0.0.1:'+str(port)
 root='/surveys-downloadables'
 def fetch(path):
  try:
   with urllib.request.urlopen(base+path) as r:return r.read()
  except HTTPError as err:return err.code
 Path('../preview.html').write_bytes(fetch(root))
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.getenv('CHROME','/tmp/chromium'),args=['--disable-dev-shm-usage','--no-sandbox'])
  err=[]
  def tab(role='anon',w=1280):
   t=b.new_page(viewport={'width':w,'height':900},extra_http_headers={'x-fixture-role':role})
   t.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
   t.on("pageerror",lambda e:err.append(str(e)))
   t.set_default_timeout(3500);t.on('dialog',lambda d:d.accept());return t
  t=tab()
  t.goto(base+'/');assert t.locator('header a[href="'+root+'"]').count()==0
  t.locator('footer a[href="'+root+'"]').click()
  assert t.url==base+root
  assert t.locator('h1').inner_text()=='Surveys & Downloadables'
  assert t.locator('.rr-item').count()==1
  for w in [1280,768,390,320]:
   t.set_viewport_size({'width':w,'height':900})
   assert t.evaluate("document.documentElement.scrollWidth<=innerWidth"),w
   assert t.locator('.rr-item a').bounding_box()['height']>=44
   if w in (1280,390):t.screenshot(path='../reader-'+str(w)+'.png',full_page=True)
  t.fill('#rr-q','renewal');assert t.locator('article:visible').count()==1
  t.select_option('#rr-cat','Forms');assert 'No matches' in t.inner_text('#rr-count')
  t.click('#rr-clear');assert t.locator('section.rr-group:visible').count()==3
  addr=t.locator('.rr-item a').get_attribute("href")
  assert addr==root+'/pathways-paperwork-checklist.pdf'
  if os.getenv('CHECK_PUBLIC_PDF')=='1':
   # No credentials, no reader or administrator session. Follow the actual selected URL.
   data=subprocess.check_output(['curl','-q','--max-time','30','--noproxy','127.0.0.1','--proto-redir','=https','-fsSL',base+addr])
   assert len(data)==1044128 and hashlib.md5(data).hexdigest()=='881a1e2e5b5f4353dfb80d37313e144e'
   with fitz.open(stream=data,filetype='pdf') as pdf:
    assert not pdf.needs_pass and len(pdf)==1 and 'Pathways Paperwork Checklist' in pdf[0].get_text()
    assert pdf[0].get_pixmap().width>0
   print('PASS signed-out DBW preview button to Google download, original 1044128 bytes, checksum, one page opened and rendered')
  print('PASS footer navigation, phone/tablet/desktop widths, keyword, related article, category and empty state')
  anchor='#download-pathways-paperwork-checklist'
  target=base+root+anchor
  for width in [320,390,768,1280]:
   page=tab(w=width)
   page.set_viewport_size({'width':width,'height':650})
   page.goto(target)
   page.wait_for_selector('article:target')
   assert page.locator('article:target').inner_text().startswith('Pathways Paperwork Checklist')
   assert page.evaluate('document.activeElement.id')==anchor[1:]
   box=page.locator('article:target a').bounding_box()
   assert 0<box['y']<650-box['height'] and page.url==target
   if width==390:page.screenshot(path='../redirect-review.png')
   page.close()
  print('PASS direct anchor entry and visible download button on four screen widths')
  for role in ['editor','journalist','designer']:
   u=tab(role);u.goto(base+'/newsroom#resources');u.wait_for_selector('[data-tab]',state='attached')
   assert not u.locator('[data-tab=resources]').count()
   u.close()
  a=tab('admin',390);a.goto(base+'/newsroom#resources')
  a.wait_for_selector('text=Pathways Paperwork Checklist')
  assert a.locator('[data-tab=resources]').count()==1
  a.context.grant_permissions(['clipboard-read','clipboard-write'])
  def copied(label):
   a.bring_to_front()
   a.get_by_text(label,exact=True).first.click()
   return a.evaluate("navigator.clipboard.readText()")
  assert copied("Copy survey redirect")==target
  assert copied("Copy PDF link")==base+addr
  a.screenshot(path='../admin.png',full_page=True)
  a.get_by_text('Add resource',exact=True).click()
  a.screenshot(path='../add.png',full_page=True)
  assert a.evaluate('document.documentElement.scrollWidth<=innerWidth')
  doc=fitz.open();doc.new_page().insert_text((50,60),'Practice resource');raw=doc.tobytes()
  a.fill('input[name=title]','Example checklist')
  a.fill('textarea[name=description]','Fictional rehearsal')
  a.fill('input[name=related]','Practice issue')
  a.set_input_files('input[name=pdf]',{'name':'fictional.pdf','mimeType':'application/pdf','buffer':raw})
  def save():
   a.check('input[name=approval]');a.click('button[type=submit]:visible')
   a.wait_for_selector('text=Add resource',state='visible')
  save()
  url=root+'/example-checklist.pdf'
  assert fetch(url)==raw
  link=copied('Copy survey redirect')
  assert link==base+root+'#download-example-checklist'
  t.goto(link)
  assert t.locator('article:target a').get_attribute('href')==url
  t.fill('#rr-q','none')
  t.select_option('#rr-cat','Forms')
  t.goto(target)
  t.wait_for_selector('article:target a')
  assert t.locator('article:target a').get_attribute('href')==addr
  a.get_by_text('Edit',exact=True).first.click()
  a.fill('input[name=title]','Updated example')
  save()
  assert fetch(url)==raw and b'Updated example' in fetch(root)
  assert copied('Copy survey redirect')==link
  a.get_by_text('Withdraw',exact=True).first.click()
  a.wait_for_selector('text=This address is reserved.')
  assert fetch(url)==404 and b'Updated example' not in fetch(root)
  gone=tab()
  gone.goto(link)
  gone.wait_for_selector('#rr-unavailable')
  assert gone.locator('article:target').count()==0
  gone.close()
  print('PASS copy buttons, multiple resource anchors, hidden filters cleared, same link after rename, unavailable notice after withdrawal')
  for category in ['Surveys','Forms']:
   a.get_by_text('Add resource',exact=True).click()
   a.fill('input[name=title]','Test '+category)
   a.fill('textarea[name=description]','Fictional rehearsal')
   a.select_option('[name=category]',category)
   a.fill('input[name=url]','https://forms.monday.com/forms/fictional'+category)
   save();t.reload();t.select_option('#rr-cat',category)
   assert t.locator('article:visible').count()==1
  assert not err,err
  b.close()
  print('PASS dashboard admin upload, anonymous byte comparison, edit at same URL, withdrawal, survey and form categories, non-admin menu')
finally:
 srv.terminate();srv.wait()
