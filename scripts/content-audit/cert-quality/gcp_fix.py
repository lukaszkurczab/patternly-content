"""One-off (merged in #12): rewrite GCP 'because it would ...' / 'This option selects ...' feedback. Usage: python3 gcp_fix.py <root>"""
import json,glob,os,re,sys
root=sys.argv[1]
changed_q=0; changed_m=0; changed_d=0
def cap(s): return s[:1].upper()+s[1:]
for f in sorted(glob.glob(os.path.join(root,'content/google-cloud-associate-cloud-engineer/*/*.json'))):
    raw=open(f).read(); qs=json.loads(raw); touched=False
    for q in qs:
        opts={o['optionId']:o['text'] for o in q['interaction'].get('options',[])}
        qt=False
        for m in q['feedback'].get('messages',[]):
            t=m['text']; opt=opts.get(m['targetId'])
            if opt is None: continue
            o=opt.rstrip('.')
            new=None
            if ' because it would ' in t and re.match(r'^This (choice |option )?',t):
                prefix=t.split(' because it would ')[0]
                rest=re.sub(r'^This (choice |option )?','',prefix)
                new=f"“{o}” {rest}, so it does not meet what this scenario requires."
            else:
                mm=re.match(r'^This option selects .+?, but the decisive requirement is (.+?)\.?$',t)
                if mm: new=f"“{o}” does not meet the decisive requirement: {mm.group(1)}."
            if new and new!=t: m['text']=new; changed_m+=1; qt=True
        d=q['feedback'].get('details',{})
        mech=d.get('mechanismOrProperty','')
        mm=re.search(r'The decisive boundary here is (.+?)\.$',mech)
        if mm:
            y=mm.group(1)
            if d.get('boundaryOrTradeoff','').strip()==y:
                d['boundaryOrTradeoff']=f"The decisive condition in this scenario is {y}."; changed_d+=1; qt=True
            ec=d.get('errorCorrection','')
            old=f"Do not replace the stated evidence with a neighboring decision. {y} is the condition that selects the answer."
            if ec==old:
                d['errorCorrection']=f"Do not replace the stated evidence with a neighboring decision: {y} is the condition that selects the answer."; changed_d+=1; qt=True
        if qt: changed_q+=1; touched=True
    if touched:
        out=json.dumps(qs,sort_keys=True,separators=(',',':'),ensure_ascii=False)
        assert json.dumps(json.loads(raw),sort_keys=True,separators=(',',':'),ensure_ascii=False)==raw, f
        open(f,'w').write(out)
print('questions',changed_q,'messages',changed_m,'details',changed_d)
