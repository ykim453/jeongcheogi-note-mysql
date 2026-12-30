"""Explicit live synthetic verification. Never accepts a database password."""
import datetime
import http.cookiejar
import json
import secrets
import ssl
import sys
import urllib.error
import urllib.request
from pathlib import Path

ORIGIN = 'https://jeongcheogi-note-mysql.onrender.com'
events = []
class SameOrigin(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not newurl.startswith(ORIGIN + '/'):
            raise RuntimeError('Cross-origin redirect refused')
        return super().redirect_request(req, fp, code, msg, headers, newurl)

class Session:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(SameOrigin(), urllib.request.HTTPCookieProcessor(self.jar), urllib.request.HTTPSHandler(context=ssl.create_default_context()))
    def call(self, method, path, body=None, csrf=True):
        headers = {'Accept':'application/json','Origin':ORIGIN,'Referer':ORIGIN+'/'}
        if body is not None:
            headers['Content-Type'] = 'application/json'
        if csrf:
            token = next((c.value for c in self.jar if c.name == 'csrftoken'),None)
            if token: headers['X-CSRFToken'] = token
        req = urllib.request.Request(ORIGIN+path, data=None if body is None else json.dumps(body,ensure_ascii=False).encode(),method=method,headers=headers)
        try:
            response = self.opener.open(req,timeout=55)
        except urllib.error.HTTPError as response:
            data=response.read()
            try: result=json.loads(data)
            except ValueError: result={'non_json_error':True}
            return response.code,result
        with response:
            data=response.read()
            try: result=json.loads(data)
            except ValueError: result={'text':data.decode('utf8','replace') if path=='/healthz' else 'non-json'}
            return response.status,result

def check(value,name):
    if not value: raise RuntimeError(name)
    events.append(name)
    print(json.dumps({'passed':name}),flush=True)

def login(username,password):
    s=Session()
    check(s.call('GET','/api/auth/me')[0]==200,'csrf-bootstrap')
    status,value=s.call('POST','/api/auth/login',{'username':username,'password':password})
    check(status==200 and value.get('authenticated') is True,'new-session-login')
    return s

def main():
    check(sys.argv[1:]==['--run-synthetic-live'],'explicit-live-test-flag')
    stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d%H%M%S')+'_'+secrets.token_hex(3)
    names=['qa_deploy_'+stamp+'_a','qa_deploy_'+stamp+'_b']
    passwords=[secrets.token_urlsafe(24),secrets.token_urlsafe(24)]
    anonymous=Session()
    check(anonymous.call('GET','/healthz')==(200,{'text':'ok'}),'healthz-https')
    check(anonymous.call('GET','/api/notebook')[0]==401,'anonymous-notebook-denied')
    sessions=[];ids=[]
    for name,password in zip(names,passwords):
        s=Session();s.call('GET','/api/auth/me')
        status,r=s.call('POST','/api/auth/register',{'username':name,'password':password})
        check(status==201 and r.get('authenticated') is True,'synthetic-register')
        ids.append(r['user']['id']);sessions.append(s)
        check(any(c.name=='jeongcheogi_session' and c.secure and any(k.lower()=='httponly' for k in c._rest) for c in s.jar),'secure-httponly-session-cookie')
    a,b=sessions
    q='qa:deployment'
    payload={'bank':{q:{'id':q,'exam':'qa','title':'합성 배포 검증','number':1,'subject':0,'stem':'합성 문항','options':['가','나','다','라'],'answer':1}},'records':{q:{'answered':True,'review':'pending','memo':'합성 검증 메모'}},'studyHistory':{'2026-12-30':{'reviewed':{q:{'questionId':q,'number':1,'subject':0}}}},'profile':{'displayName':'합성 계정 A'},'settings':{'dailyGoal':5}}
    status,initial=a.call('GET','/api/notebook')
    check(status==200 and initial['payload']['bank']=={},'new-account-empty')
    status,saved=a.call('PUT','/api/notebook',{'expectedRevision':initial['revision'],'payload':payload})
    check(status==200 and saved['payload']==payload,'progress-memo-history-profile-saved')
    check(b.call('GET','/api/notebook')[1]['payload']['bank']=={},'second-account-isolated')
    check(b.call('GET','/api/notebook?user_id='+ids[0])[1]['payload']['bank']=={},'owner-query-cannot-select-another-account')
    check(a.call('PUT','/api/notebook',{'expectedRevision':initial['revision'],'payload':payload})[0]==409,'stale-revision-denied')
    check(a.call('PUT','/api/notebook',{'expectedRevision':saved['revision'],'payload':payload},csrf=False)[0]==403,'csrf-required')
    a2=login(names[0],passwords[0])
    check(a2.call('GET','/api/notebook')[1]['payload']==payload,'separate-session-progress-restored')
    check(a.call('POST','/api/auth/logout',{})[0]==200 and a.call('GET','/api/notebook')[0]==401,'logout-revokes-session')
    out=Path('.qa');out.mkdir(exist_ok=True)
    report={'origin':ORIGIN,'test_accounts':names,'test_user_ids':ids,'checks':events,'phase':'before-restart'}
    (out/'deployed-result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
    print('READY_FOR_RESTART',flush=True)
    check(input().strip()=='resume','restart-resume-signal')
    check(a2.call('GET','/api/auth/me')[1].get('authenticated') is True,'session-survives-server-restart')
    a3=login(names[0],passwords[0])
    check(a3.call('GET','/api/notebook')[1]['payload']==payload,'fresh-login-progress-survives-server-restart')
    check(b.call('GET','/api/notebook')[1]['payload']['bank']=={},'second-account-still-isolated-after-restart')
    for s in (a3,b):
        check(s.call('POST','/api/notebook/reset',{})[0]==200,'synthetic-notebook-reset-after-test')
        s.call('POST','/api/auth/logout',{})
    a2.call('POST','/api/auth/logout',{})
    report.update(phase='complete',checks=events,synthetic_progress_cleared=True,synthetic_accounts_retained=True)
    (out/'deployed-result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
    print('LIVE_VERIFICATION_COMPLETE',flush=True)

if __name__=='__main__':
    try: main()
    except Exception as error:
        print(json.dumps({'failure':type(error).__name__,'check':str(error) if isinstance(error,RuntimeError) else 'details withheld'}),flush=True)
        raise SystemExit(1)
