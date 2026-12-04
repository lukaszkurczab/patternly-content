"""Defect detectors for certification banks (template stem, broken feedback, generic feedback, internal tags,
self-refuting distractors, implausible distractors, key >=1.5x longest distractor).
Usage: python3 flags.py sample|full   (QROOT=<content repo root>)"""
import sys,re,random,json
sys.path.insert(0,'.')
from dump import load
banks={'GCP ACE':'google-cloud-associate-cloud-engineer','AWS SAA':'aws-certified-solutions-architect-associate','AZ-104':'microsoft-azure-administrator-associate-az-104','AI-901':'microsoft-azure-ai-fundamentals-ai-901','CCA-P':'claude-certified-architect-professional-certification'}
ABS=re.compile(r'dns record|dns ttl|billing account|display name|billing export|billing budget|cache key|notebook color|display colou?r',re.I)
OFF=re.compile(r'\bDNS\b|billing|\bbudget|cache (key|entr|namespace)|trace (span|scope)|cloud profiler|gmail|display name|\bTTL\b|invoice|\bfonts?\b|colou?r|screenshot|\blogo|corrupt|metric label|maintenance window|profiler|spreadsheet|wallpaper|theme',re.I)
def offtopic(q,wrong,keytext):
    ctx=(q['prompt']+' '+keytext).lower()
    for o in wrong:
        for m in OFF.finditer(o['text']):
            if m.group(0).lower() not in ctx: return True
    return False
def flags(q):
    f=set(); it=q['interaction']; a=q['answer'].get('optionId')
    if ' must address ' in q['prompt'] and 'The team has a clear requirement' in q['prompt']: f.add('template_stem')
    if it['type']=='choice_single':
        msgs={m['targetId']:m['text'] for m in q['feedback'].get('messages',[])}
        L={o['optionId']:len(o['text']) for o in it['options']}
        if L[a]>=1.5*max(v for k,v in L.items() if k!=a): f.add('length_cue')
        wrong=[o for o in it['options'] if o['optionId']!=a]
        if any((m:=ABS.search(o['text'])) and m.group(0).lower() not in q['prompt'].lower() for o in wrong): f.add('implausible_distractor')
        if any(';' in o['text'] and msgs.get(o['optionId']) and msgs[o['optionId']].rstrip('.').lower() in o['text'].lower() for o in wrong): f.add('self_refuting')
        keytext=[o['text'] for o in it['options'] if o['optionId']==a][0]
        if offtopic(q,wrong,keytext): f.add('offtopic_distractor')
        if sum(o['text'].startswith('Only ') for o in wrong)>=2 and not keytext.startswith('Only '): f.add('only_cue')
        mt=list(msgs.values())
        if len(mt)>1 and len(set(mt))==1: f.add('generic_feedback')
        if any(re.search(r'because it would (a|an|the|only|[A-Z])',t) or t.startswith('This option selects ') or 'It can look plausible because it addresses part of' in t for t in mt): f.add('broken_feedback')
        ctx=(q['prompt']+' '.join(o['text'] for o in it['options'])).lower()
        if any(t.lower() not in ctx for t in re.findall(r'\b[a-z0-9]+_[a-z0-9_]+\b',q['feedback']['reason'])): f.add('internal_tag')
    return f
if __name__=='__main__':
    which=sys.argv[1] if len(sys.argv)>1 else 'sample'
    for name,t in banks.items():
        qs=load(t)
        sel=random.Random(42).sample(qs,30) if which=='sample' else qs
        fl=[flags(q) for q in sel]
        anyd=sum(1 for x in fl if x)
        from collections import Counter
        c=Counter(k for x in fl for k in x)
        print(f"{name}: n={len(sel)} anyDefect={anyd} ({anyd/len(sel):.0%}) {dict(c)}")
