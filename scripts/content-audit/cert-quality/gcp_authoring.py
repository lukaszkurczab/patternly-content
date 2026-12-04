"""GCP ACE authoring helpers (2026-12). Authored distractors replace off-topic ones in place (question IDs unchanged).
  python3 gcp_authoring.py show <ROOT> <unit e.g. N18-B01> [from] [to]     compact view for authoring
  python3 gcp_authoring.py apply <ROOT> <patch.txt>                       apply patch text (format below)
Patch format, blocks separated by blank lines, unit header lines start with '#':
  # N18-B01
  3                      <- question number (suffix of questionId)
  S: new stem            <- optional
  K: new key text        <- optional
  R: new reason          <- optional
  - distractor | message
  - distractor | message
  - distractor | message
Distractors replace the three wrong options in order ('=' as text keeps the option text; '=' as message keeps the message); messages become the wrong-option feedback."""
import json,glob,os,re,sys
LEN=1.3
def unit_file(root,unit):
    n=unit.replace('-','')  # N18B01
    for f in glob.glob(os.path.join(root,'content/google-cloud-associate-cloud-engineer/*/GCPACE-%s.json'%unit)): return f
    raise SystemExit('no unit '+unit)
def dump(o): return json.dumps(o,sort_keys=True,separators=(',',':'),ensure_ascii=False)
def show(root,unit,a=1,b=999):
    qs=json.load(open(unit_file(root,unit)))
    for q in qs:
        n=int(q['questionId'].rsplit('-',1)[1])
        if not a<=n<=b: continue
        it=q['interaction']['options']; k=q['answer']['optionId']
        key=[o for o in it if o['optionId']==k][0]['text']
        print(f"{n}. {q['prompt']}\n   K({len(key)}): {key}\n   R: {q['feedback']['reason']}")
def parse(text):
    out={}; unit=None; cur=None
    for line in text.splitlines():
        line=line.rstrip()
        if line.startswith('# '): unit=line[2:].strip(); out.setdefault(unit,{}); cur=None; continue
        if not line.strip(): continue
        if re.fullmatch(r'\d+',line.strip()): cur={'d':[]}; out[unit][int(line)]=cur; continue
        if line[:2] in ('S:','K:','R:'): cur[line[0]]=line[2:].strip(); continue
        if line.startswith('- '):
            t,m=line[2:].split(' | ',1); cur['d'].append((t.strip(),m.strip())); continue
        raise SystemExit('bad line: '+line)
    return out
def apply(root,path):
    P=parse(open(path).read()); warn=[]; cnt=0
    for unit,items in P.items():
        f=unit_file(root,unit); raw=open(f).read(); qs=json.loads(raw)
        for q in qs:
            n=int(q['questionId'].rsplit('-',1)[1])
            if n not in items: continue
            ch=items[n]; assert len(ch['d']) in (0,3),(unit,n)
            if 'S' in ch: q['prompt']=ch['S']
            if 'R' in ch: q['feedback']['reason']=ch['R']
            opts=q['interaction']['options']; k=q['answer']['optionId']
            if 'K' in ch:
                for o in opts:
                    if o['optionId']==k: o['text']=ch['K']
            wrong=[o for o in opts if o['optionId']!=k]
            if ch['d']:
                msgs=[]; oldm={x['targetId']:x['text'] for x in q['feedback'].get('messages',[])}
                for o,(t,m) in zip(wrong,ch['d']):
                    if t!='=': o['text']=t
                    if m=='=': m=oldm[o['optionId']]
                    msgs.append({'kind':'wrong_option','targetId':o['optionId'],'text':m})
                q['feedback']['messages']=msgs
            key=[o['text'] for o in opts if o['optionId']==k][0]
            L=[len(o['text']) for o in wrong]
            if len(key)>=LEN*max(L): warn.append(f"{unit}-{n:03d} LONG key {len(key)} vs {max(L)}")
            if len({o['text'].lower() for o in opts})<4: warn.append(f"{unit}-{n:03d} DUP option")
            cnt+=1
        open(f,'w').write(dump(qs)+('\n' if raw.endswith('\n') else ''))
    print('applied',cnt); print('\n'.join(warn))
if __name__=='__main__':
    c=sys.argv[1]
    if c=='show': show(sys.argv[2],sys.argv[3],*(int(x) for x in sys.argv[4:6]))
    else: apply(sys.argv[2],sys.argv[3])
