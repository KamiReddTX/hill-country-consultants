from playwright.sync_api import sync_playwright
import subprocess,fitz,httpx,os,sys,datetime
srv=subprocess.Popen(['node','checks/library-preview.mjs'],stdout=subprocess.PIPE,text=True)
try:
 for line in srv.stdout:
  if line.startswith('READY '):base='http://127.0.0.1:'+line.split()[1];break
 session=httpx.Client(trust_env=False)
 def post(action,role='admin',want=200,**data):
  r=session.post(base+'/api/articles',headers={'x-dbw':'1','x-fixture-role':role},json=dict(action=action,**data))
  assert r.status_code==want,(r.status_code,r.text[:160])
  return r.json()
 def res(**data):
  r=session.post(base+'/api/reader-resources',headers={'x-dbw':'1','x-fixture-role':'admin'},files={k:(None,v) for k,v in data.items()})
  assert r.status_code==200,r.text
  return r.json()['items']
 def read(path,code=200):
  r=session.get(base+path)
  assert r.status_code==code,(r.status_code,r.text[:180])
  return r.text
 for name,category in [('Sample survey','Surveys'),('Other survey','Surveys'),('Practice form','Forms')]:
  res(action='approve',approval='public',category=category,title=name,description='Practice only',url='https://forms.monday.com/forms/'+name.replace(' ',''))
 for role in ['journalist','designer']:post('resourceChoices',role,403)
 assert len(post('resourceChoices','editor')['choices'])==4
 for bad in [['private-evidence.pdf'],['sample-survey','other-survey'],['https://example.invalid']]:
  post('save',want=400,article=dict(resourceKeys=bad))
 post('save','journalist',403,article={'resourceKeys':['sample-survey']})
 print('PASS role checks, private links, unknown keys, one survey rule')
 root='/surveys-downloadables'
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.getenv('CHROME','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
  a=browser.new_page(viewport={'width':390,'height':820},extra_http_headers={'x-fixture-role':'admin'},device_scale_factor=2)
  err=[];a.on('pageerror',lambda e:err.append(str(e)))
  a.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
  a.set_default_timeout(5000);a.on('dialog',lambda d:d.accept())
  a.goto(base+'/newsroom#edit')
  a.wait_for_selector('[name=resourceFreeDownloads]')
  a.fill('input[name="title"]','Sample DBW story')
  a.select_option('[name=section]','news')
  a.locator('.rte [contenteditable=true]').first.fill('Practice story. No real article or survey.')
  a.select_option('[name=resourceSurveys]','sample-survey')
  a.select_option('[name=resourceFreeDownloads]','pathways-paperwork-checklist.pdf')
  a.select_option('[name=resourceForms]','practice-form')
  a.get_by_text('Upload new PDF',exact=True).click()
  modal=a.locator('dialog')
  modal.locator('[name=title]').fill('Practice handout')
  modal.locator('[name=description]').fill('Example PDF')
  doc=fitz.open();doc.new_page().insert_text((60,70),'Fictional handout')
  modal.locator('input[name=pdf]').set_input_files({'name':'exercise.pdf','mimeType':'application/pdf','buffer':doc.tobytes()})
  modal.locator('[name=approval]').check()
  modal.locator('button[type=submit]').click()
  a.wait_for_selector('text=Practice handout')
  assert a.input_value('input[name=title]')=='Sample DBW story'
  a.locator('form.nr__editor button[type=submit]').click()
  a.wait_for_function('()=>location.hash.startsWith("#edit/")', timeout=5000)
  item=a.url.split('#edit/')[1]
  a.reload();a.wait_for_selector('[name=resourceFreeDownloads]')
  assert a.input_value('[name=resourceSurveys]')=='sample-survey'
  assert a.locator('.nr__resourceChoice').count()==3
  a.get_by_role('button',name='Remove Practice form').click()
  assert a.locator('.nr__resourceChoice').count()==2
  a.select_option('[name=resourceForms]','practice-form')
  panel=a.locator('.nr__resourcePanel')
  assert panel.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
  panel.screenshot(path='../story-picker.png')
  for width in [320,390,1280]:
   a.set_viewport_size({'width':width,'height':880})
   assert panel.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
  assert not err,err
  browser.close()
 print('PASS article dropdown, multiple downloads, form, survey, inline PDF upload, removal, draft save and reopen, mobile and desktop')
 story=post('get',id=item)['article']
 assert len(story['resourceKeys'])==4
 path='/articles/'+story['slug']
 read(path,404)
 assert 'Sample DBW story' not in read(root)
 pending=dict(story,status='published')
 post('save',article=pending,want=400)
 review=dict(verdict='READY',coverage='US',privacy=True,rights=True,allFacts=True,original=True,checked='Fictional test',agencyCase=False,interview='none',evidence=[dict(kind='Claim',fact='Mock',verified=True,url='https://example.org/source')])
 def save(**edits):
  global story
  obj={**story,'baseUpdatedAt':story['updatedAt'],'photoException':'Fictional rehearsal','review':review,**edits}
  story=post('save',article=obj)['article']
 save(status='scheduled',publishAt='2099-01-01T10:00:00Z')
 assert 'Sample DBW story' not in read(root)
 save(status='published',publishAt='2027-01-01T01:00:00Z')
 html=read(path)
 assert root+'#download-pathways-paperwork-checklist' in html and root+'#download-practice-handout' in html and root+'/sample-survey' in html and root+'/practice-form' in html
 assert read(root).count('href="'+path+'"')==4
 save(title='Updated sample',slug='updated-test')
 path='/articles/updated-test'
 assert read(root).count('href="'+path+'"')==4 and 'Sample DBW story' not in read(root)
 row=next(x for x in res(action='list') if x['slug']=='practice-handout.pdf')
 res(action='withdraw',slug=row['slug'],revision=row['revision'])
 assert 'practice-handout' not in read(path)
 save(resourceKeys=['sample-survey'])
 assert read(root).count('href="'+path+'"')==1
 save(status='draft',review={'verdict':'HOLD'})
 assert path not in read(root)
 read(path,404)
 print('PASS two-way links after publication, draft and schedule privacy, HOLD enforcement, renamed story, withdrawal, unlinking and retraction')
finally:
 srv.terminate();srv.wait()
