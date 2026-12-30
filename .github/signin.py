import base64,hashlib,json,os,urllib.parse as u,http.client
b=lambda d:base64.urlsafe_b64encode(d).decode().rstrip('=')
v=b(os.urandom(32));state=b(os.urandom(16))
q=u.urlencode(dict(method='email',email='adam@example.test',client='ios',challenge=b(hashlib.sha256(v.encode()).digest()),state=state))
url='/auth/start?'+q;cookie=''
def go(m,p,body=None,h={}):
    c=http.client.HTTPConnection('localhost',3100);c.request(m,p,body,h);r=c.getresponse();return r,r.read()
for _ in range(10):
    r,_b=go('GET',url,h={'Cookie':cookie} if cookie else {})
    if r.getheader('Set-Cookie'): cookie=r.getheader('Set-Cookie').split(';')[0]
    loc=r.getheader('Location');p=u.urlparse(loc)
    if p.scheme and not p.scheme.startswith('http'): break
    url=p.path+('?'+p.query if p.query else '')
code=u.parse_qs(p.query)['code'][0]
r,body=go('POST','/api/v1/auth/device',json.dumps(dict(code=code,verifier=v,platform='ios',device_name='Pictures')),{'Content-Type':'application/json'})
print(json.loads(body)['token'])
