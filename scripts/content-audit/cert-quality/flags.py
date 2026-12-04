"""Defect detectors for certification banks (template stem, broken feedback, generic feedback, internal tags,
self-refuting distractors, implausible distractors, key >=1.5x longest distractor).
Usage: python3 flags.py sample|full   (QROOT=<content repo root>)"""
import sys,re,random,json
sys.path.insert(0,'.')
from dump import load
banks={'GCP ACE':'google-cloud-associate-cloud-engineer','AWS SAA':'aws-certified-solutions-architect-associate','AZ-104':'microsoft-azure-administrator-associate-az-104','AI-901':'microsoft-azure-ai-fundamentals-ai-901','CCA-P':'claude-certified-architect-professional-certification'}
ABS=re.compile(r'dns record|dns ttl|billing account|display name|billing export|billing budget|cache key|notebook color|display colou?r',re.I)
OFF=re.compile(r'\bDNS\b|billing|\bbudget|cache (key|entr|namespace)|trace (span|scope)|cloud profiler|gmail|display name|\bTTL\b|invoice|\bfonts?\b|colou?r|screenshot|\blogo|corrupt|metric label|maintenance window|profiler|spreadsheet|wallpaper|theme',re.I)
ABSURD=re.compile(r"\b(poem|headset|desks?|font|fonts|color scheme|colou?r theme|dark theme|logo|icons?|browser tab|background music|favorite prompts|screenshot|marketing slide|rack number|lens color|tweets)\b",re.I)
ABSOLUTE=re.compile(r"\b(always|never|impossible|cannot|guarantee[sd]?|completely|entirely|no one|nothing|none|in every|for every|all cases)\b",re.I)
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
        if any((m:=ABSURD.search(o['text'])) and m.group(0).lower() not in q['prompt'].lower() for o in wrong): f.add('absurd_distractor')
        key=[o for o in it['options'] if o['optionId']==a][0]['text']
        na=sum(1 for o in wrong if ABSOLUTE.search(o['text']))
        if na>=2 and not ABSOLUTE.search(key): f.add('absolute_cue')
        if L[a]>=1.3*max(v for k,v in L.items() if k!=a): f.add('length_mild')
        if len({o['text'].strip().lower() for o in it['options']})<len(it['options']): f.add('duplicate_options')
        mt=list(msgs.values())
        if any(len(t)<25 for t in mt): f.add('short_feedback')
        if len(mt)>1 and len(set(mt))==1: f.add('generic_feedback')
        if any(len(t.split())<8 for t in mt): f.add('short_feedback')
        if any(re.search(r'because it would (a|an|the|only|[A-Z])',t) or t.startswith('This option selects ') or 'It can look plausible because it addresses part of' in t for t in mt): f.add('broken_feedback')
        ctx=(q['prompt']+' '.join(o['text'] for o in it['options'])).lower()
        if any(t.lower() not in ctx for t in re.findall(r'\b[a-z0-9]+_[a-z0-9_]+\b',q['feedback']['reason'])): f.add('internal_tag')
    return f
ABS2=re.compile(r"\b(always|never|every|only|any|all|none|nothing|no one|impossible|cannot|guarantee[sd]?|completely|entirely|without considering|regardless)\b",re.I)
def flags2(q):
    """Sample-audit detectors (04.12.2026): key punctuation, key length vs nearest option (both ways), >=2 absolute distractors, slogan distractors."""
    f=set(); it=q['interaction']
    if it['type']!='choice_single': return f
    a=q['answer']['optionId']; opts=it['options']
    key=[o['text'] for o in opts if o['optionId']==a][0]; wrong=[o['text'] for o in opts if o['optionId']!=a]
    kd=key.rstrip().endswith('.')
    if sum(w.rstrip().endswith('.')!=kd for w in wrong)>=2: f.add('punct_mismatch')
    near=min(wrong,key=lambda w:abs(len(w)-len(key)))
    if len(key)>=1.3*len(near) or len(key)<=0.75*len(near): f.add('length_near')
    if sum(bool(ABS2.search(w)) for w in wrong)>=2 and not ABS2.search(key): f.add('abs2_cue')
    return f
if __name__=='__main__':
    which=sys.argv[1] if len(sys.argv)>1 else 'sample'
    for name,t in banks.items():
        qs=load(t)
        sel=random.Random(42).sample(qs,30) if which=='sample' else qs
        fl=[flags(q)|flags2(q) for q in sel]
        anyd=sum(1 for x in fl if x)
        from collections import Counter
        c=Counter(k for x in fl for k in x)
        print(f"{name}: n={len(sel)} anyDefect={anyd} ({anyd/len(sel):.0%}) {dict(c)}")
