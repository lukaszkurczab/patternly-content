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
# Track-dependent vocabulary (2026-12-05): words that are off-topic or absurd in a cloud/AI certification bank are
# core subject matter in frontend banks (colours, fonts, icons, themes, browser tabs, cache keys, DNS/TTL for delivery).
# Keyed by trackId; offtopic/absurd/implausible detectors ignore these matches for that track only.
TRACK_VOCAB={'frontend-system-design-interview':re.compile(
    r'^(colou?rs?|colou?r (scheme|theme)|dark theme|themes?|fonts?|icons?|logo|browser tab|screenshot|'
    r'cache (key|entr|namespace)|dns( record| ttl)?|ttl|display colou?r|budget|profiler)$',re.I),
  # AZ-104 (2026-12-05): Azure DNS and TTLs, billing and budgets (cost management), Entra display names and corrupted
  # VM agents/OS disks are exam subject matter; the generic detectors flagged real misconceptions built on them.
  'microsoft-azure-administrator-associate-az-104':re.compile(
    r'^(dns( record| ttl)?|ttl|billing( account| export| budget)?|budgets?|display name|corrupt)$',re.I)}
def domain_term(q,word):
    p=TRACK_VOCAB.get(q.get('trackId'))
    return bool(p and p.match(word.strip()))
def offtopic(q,wrong,keytext):
    ctx=(q['prompt']+' '+keytext).lower()
    for o in wrong:
        for m in OFF.finditer(o['text']):
            if m.group(0).lower() not in ctx and not domain_term(q,m.group(0)): return True
    return False
def flags(q):
    f=set(); it=q['interaction']; a=q['answer'].get('optionId')
    if ' must address ' in q['prompt'] and 'The team has a clear requirement' in q['prompt']: f.add('template_stem')
    if it['type']=='choice_single':
        msgs={m['targetId']:m['text'] for m in q['feedback'].get('messages',[])}
        L={o['optionId']:len(o['text']) for o in it['options']}
        if L[a]>=1.5*max(v for k,v in L.items() if k!=a): f.add('length_cue')
        wrong=[o for o in it['options'] if o['optionId']!=a]
        if any((m:=ABS.search(o['text'])) and m.group(0).lower() not in q['prompt'].lower() and not domain_term(q,m.group(0)) for o in wrong): f.add('implausible_distractor')
        if any(';' in o['text'] and msgs.get(o['optionId']) and msgs[o['optionId']].rstrip('.').lower() in o['text'].lower() for o in wrong): f.add('self_refuting')
        keytext=[o['text'] for o in it['options'] if o['optionId']==a][0]
        if offtopic(q,wrong,keytext): f.add('offtopic_distractor')
        if sum(o['text'].startswith('Only ') for o in wrong)>=2 and not keytext.startswith('Only '): f.add('only_cue')
        if any((m:=ABSURD.search(o['text'])) and m.group(0).lower() not in q['prompt'].lower() and not domain_term(q,m.group(0)) for o in wrong): f.add('absurd_distractor')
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
ABS3=re.compile(r"\b(is not|are not|cannot|can't|neither|nor|alone|mandatory|required to|must be replaced|free of charge|only|always|never|every|any|all|none|impossible|guarantee[sd]?|completely|entirely|regardless)\b",re.I)
STOCK=re.compile(r"\b(temperature|max(imum)? tokens?|top[- ]p|deployment name)\b",re.I)
def key_stats(qs):
    """Per unit: share of choice questions whose key is the strictly longest / strictly shortest option."""
    from collections import defaultdict
    U=defaultdict(lambda:[0,0,0])
    for q in qs:
        if q['interaction']['type']!='choice_single': continue
        L={o['optionId']:len(o['text']) for o in q['interaction']['options']}; a=q['answer']['optionId']
        oth=[v for k,v in L.items() if k!=a]; u=U[q['mentalUnitId']]
        u[0]+=1; u[1]+=L[a]>max(oth); u[2]+=L[a]<min(oth)
    return {k:{'n':v[0],'key_longest_share':v[1]/v[0],'key_shortest_share':v[2]/v[0]} for k,v in U.items()}
def common_prefix(q):
    """>=3 options (distractors only) opening with the same two words while the key does not."""
    it=q['interaction']
    if it['type']!='choice_single': return False
    a=q['answer']['optionId']; pre=lambda t:' '.join(t.lower().split()[:2])
    from collections import Counter
    c=Counter(pre(o['text']) for o in it['options'] if o['optionId']!=a); key=pre([o['text'] for o in it['options'] if o['optionId']==a][0])
    return any(n>=3 and k!=key for k,n in c.items())
# Narrow sibling-noun groups (2026-12-05): the modality groups (image/video/audio/speech...) flagged mostly correct contrasts.
CONTRAST=[set(g.split()) for g in ("receipt receipts invoice invoices contract contracts passport passports","metadata color colour")]
def feedback_noun_mismatch(q):
    """A wrong-option message names a noun from a contrast group that the option does not, while the option names another noun of that group (receipt vs invoice)."""
    it=q['interaction']
    if it['type']!='choice_single': return False
    opt={o['optionId']:o['text'].lower() for o in it['options']}
    for m in q['feedback'].get('messages',[]):
        t=opt.get(m['targetId']); 
        if t is None: continue
        mw=set(re.findall(r'[a-z]+',m['text'].lower())); ow=set(re.findall(r'[a-z]+',t))
        for g in CONTRAST:
            if (ow&g) and (mw&g) and not (ow&g)&(mw&g) and not (mw&g)&set(re.findall(r'[a-z]+',q['prompt'].lower())): return True
    return False
def stock_counts(qs):
    """How many questions use each stock phrase as a distractor (phrase absent from the stem)."""
    from collections import Counter
    c=Counter()
    for q in qs:
        it=q['interaction']
        if it['type']!='choice_single': continue
        a=q['answer']['optionId']; seen=set()
        for o in it['options']:
            if o['optionId']==a: continue
            for m in STOCK.finditer(o['text']):
                if m.group(0).lower() not in q['prompt'].lower(): seen.add(m.group(0).lower())
        c.update(seen)
    return c
def flags3(q):
    f=set(); it=q['interaction']
    if it['type']!='choice_single': return f
    a=q['answer']['optionId']; opts=it['options']
    key=[o['text'] for o in opts if o['optionId']==a][0]; wrong=[o['text'] for o in opts if o['optionId']!=a]
    if sum(bool(ABS3.search(w)) for w in wrong)>=2 and not ABS3.search(key): f.add('abs3_cue')
    if common_prefix(q): f.add('common_prefix')
    if feedback_noun_mismatch(q): f.add('feedback_mismatch')
    if len(q['feedback'].get('reason','').split())<=4: f.add('short_reason')
    return f
if __name__=='__main__':
    if len(sys.argv)>1 and sys.argv[1]=='keystats':
        qs=load(banks['AI-901']); tot=0
        for u,v in sorted(key_stats(qs).items()): print(u,v['n'],f"{v['key_longest_share']:.0%} {v['key_shortest_share']:.0%}")
        print('stock',dict(stock_counts(qs))); sys.exit()
    which=sys.argv[1] if len(sys.argv)>1 else 'sample'
    for name,t in banks.items():
        qs=load(t)
        sel=random.Random(42).sample(qs,30) if which=='sample' else qs
        fl=[flags(q)|flags2(q) for q in sel]
        anyd=sum(1 for x in fl if x)
        from collections import Counter
        c=Counter(k for x in fl for k in x)
        print(f"{name}: n={len(sel)} anyDefect={anyd} ({anyd/len(sel):.0%}) {dict(c)}")
