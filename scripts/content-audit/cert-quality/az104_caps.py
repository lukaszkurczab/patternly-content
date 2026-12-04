"""One-off (merged in #13): capitalise AZ-104 feedback fragments, code-format KQL/Bicep keywords. Usage: python3 az104_caps.py <root>"""
import json,glob,os,re,sys
root=sys.argv[1]
code={'existing','copyIndex','where','extend','join','render','timechart','resourceId-family','summarize','project'}
def fix(t):
    w=t.split()[0]
    if w in code:
        return '`'+w+'`'+t[len(w):]
    return t[:1].upper()+t[1:]
n=0
for f in sorted(glob.glob(os.path.join(root,'content/microsoft-azure-administrator-associate-az-104/*/*.json'))):
    raw=open(f).read(); qs=json.loads(raw); touched=False
    for q in qs:
        old=[m['text'] for m in q['feedback']['messages']]
        ch=False
        for m in q['feedback']['messages']:
            if m['text'][:1].islower(): m['text']=fix(m['text']); ch=True; n+=1
        if ch:
            d=q['feedback']['details']; ec=d.get('errorCorrection','')
            if ec==' '.join(old): d['errorCorrection']=' '.join(m['text'] for m in q['feedback']['messages'])
            else:
                for o,m in zip(old,q['feedback']['messages']):
                    if o!=m['text'] and o in ec: ec=ec.replace(o,m['text'])
                d['errorCorrection']=ec
            touched=True
    if touched:
        nl='\n' if raw.endswith('\n') else ''
        open(f,'w').write(json.dumps(qs,sort_keys=True,separators=(',',':'),ensure_ascii=False)+nl)
print('messages',n)
