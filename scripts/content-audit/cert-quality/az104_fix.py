"""One-off (merged in #13): strip self-refuting tails from AZ-104 distractors. Usage: python3 az104_fix.py <root>"""
import json,glob,os,re,sys
root=sys.argv[1]
manual={('az104-AZ104-N01-B08-012',"The users lack subscription Contributor; product licensing is separate from Azure RBAC."):"The users lack subscription Contributor.",
        ('az104-AZ104-N01-B08-012',"The group has no Azure region; groups do not carry a licensing region."):"The group has no Azure region.",
        ('az104-AZ104-N01-B08-012',"The CSV file name is too long; processing reached per-user licensing already."):"The CSV file name is too long."}
def cap(s): return s[:1].upper()+s[1:] if s else s
nq=no=nm=ne=0
for f in sorted(glob.glob(os.path.join(root,'content/microsoft-azure-administrator-associate-az-104/*/*.json'))):
    raw=open(f).read(); qs=json.loads(raw); touched=False
    for q in qs:
        a=q['answer']['optionId']; msgs={m['targetId']:m for m in q['feedback']['messages']}
        qt=False
        for o in q['interaction']['options']:
            if o['optionId']==a or ';' not in o['text']: continue
            m=msgs.get(o['optionId'])
            new=None
            if (q['questionId'],o['text']) in manual: new=manual[(q['questionId'],o['text'])]
            elif m and m['text'].rstrip('.').lower() in o['text'].lower():
                head=o['text'].split(';',1)[0].rstrip()
                new=head.rstrip('.')+'.'
            if new: o['text']=new; no+=1; qt=True
        if qt:
            old_msgs=[m['text'] for m in q['feedback']['messages']]
            for m in q['feedback']['messages']:
                if m['text'][:1].islower(): m['text']=cap(m['text']); nm+=1
            d=q['feedback']['details']; ec=d.get('errorCorrection','')
            if ec and ec==' '.join(old_msgs):
                d['errorCorrection']=' '.join(m['text'] for m in q['feedback']['messages']); ne+=1
            elif ec and re.search(r'(^|\. )[a-z]',ec):
                d['errorCorrection']=re.sub(r'(^|\. )([a-z])',lambda mm: mm.group(1)+mm.group(2).upper(),ec); ne+=1
            nq+=1; touched=True
    if touched:
        nl='\n' if raw.endswith('\n') else ''
        assert json.dumps(json.loads(raw),sort_keys=True,separators=(',',':'),ensure_ascii=False)+nl==raw, f
        open(f,'w').write(json.dumps(qs,sort_keys=True,separators=(',',':'),ensure_ascii=False)+nl)
print('questions',nq,'options',no,'messages capitalized',nm,'errorCorrection',ne)
