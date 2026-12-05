"""Full-rule scan for one certification bank (default: GCP ACE), round 3 (2026-12).
Combines flags.py with the rules a rule-only scan used to miss (see the AI-901 independent sample, 2026-12-04):
  punct_mismatch     key ends with different punctuation than the distractors (e.g. key has a final '.', distractors do not)
  len_long           key is the longest option and >= 1.3x the second-longest
  len_short          key is the shortest option and <= 0.75x the second-shortest
  absolute_multi     >= 2 distractors contain always/never/every/only/any/all/none/etc. and the key does not
  slogan             a distractor is <= 3 words while the key has >= 6 words (slogan-like hint)
  repeated_distractor the same distractor text is used in >= 3 different questions of the bank
  short_key_feedback a wrong-option message is shorter than 8 words or repeated inside the question
  shared_prefix      >= 2 distractors start with the same 3 words (e.g. 'X alone, because')
  stock_phrase       a distractor's first 5 words recur in > 5 questions of the bank
  hedge_distractor   >= 2 distractors use is not/cannot/neither/alone/mandatory while the key does not
  flags.py round 3 (2026-12-05, AI-901 second sample): abs3_cue (wider absolute/hedge list), common_prefix (>=3 distractors
  open with the same two words, key does not), feedback_mismatch (message names receipt while option says invoice, etc.),
  short_reason (reason <= 4 words), plus flags2 (punct_mismatch, length_near, abs2_cue)
  stock_distractor   a distractor names temperature / max tokens / top-p / deployment name while the stem and key do not
                     (stems that ask about a parameter or setting are exempt)
Unit metric (python3 fl.py share): share of questions whose key is the longest / shortest option (target <= 30%).
Usage (QROOT=<checkout root> to scan another worktree; default is this checkout):
  python3 fl.py scan [unit-prefix ...]       per-unit counts and total
  python3 fl.py show <unit-prefix> [-m]      flagged questions with option lengths and the limit for the key
  python3 fl.py list <unit-prefix>           one line per flagged question: id and flags
"""
import os,re,sys
from collections import Counter,defaultdict
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('QROOT',os.path.abspath(os.path.join(os.path.dirname(__file__),'../../..')))
from dump import load
from flags import flags as base_flags, flags2, flags3, STOCK
TRACK=os.environ.get('TRACK','google-cloud-associate-cloud-engineer')  # e.g. TRACK=microsoft-azure-ai-fundamentals-ai-901
# Round-3 extras are on by default for banks other than GCP ACE (keeps the GCP metric comparable); FL_ROUND3=0/1 overrides.
ROUND3=os.environ.get('FL_ROUND3','0' if TRACK=='google-cloud-associate-cloud-engineer' else '1')=='1'
def unit_of(q): return q['mentalUnitId'].split('-',1)[1]
ABS_WORDS=re.compile(r"\b(always|never|every|only|any|all|none|no|entirely|completely|automatically|guarantee[sd]?|impossible|cannot|must)\b",re.I)
def norm(t): return re.sub(r'\s+',' ',t.strip().lower().rstrip('.'))
def term(t): return t.strip()[-1:] if t.strip()[-1:] in '.?!;' else ''
def repeated_index(qs):
    c=defaultdict(set)
    for q in qs:
        if q['interaction']['type']!='choice_single': continue
        a=q['answer']['optionId']
        for o in q['interaction']['options']:
            if o['optionId']!=a: c[norm(o['text'])].add(q['questionId'])
    return {k for k,v in c.items() if len(v)>=3}
def extra(q,rep):
    f=set()
    if q['interaction']['type']!='choice_single': return f
    a=q['answer']['optionId']; o=q['interaction']['options']
    key=[x['text'] for x in o if x['optionId']==a][0]
    wrong=[x['text'] for x in o if x['optionId']!=a]
    if sum(term(w)!=term(key) for w in wrong)>=2: f.add('punct_mismatch')
    L=sorted(len(x['text']) for x in o); k=len(key)
    if k==L[-1] and k>L[-2] and k>=1.3*L[-2]: f.add('len_long')
    if k==L[0] and k<L[1] and k<=0.75*L[1]: f.add('len_short')
    if sum(bool(ABS_WORDS.search(w)) for w in wrong)>=2 and not ABS_WORDS.search(key): f.add('absolute_multi')
    if len(key.split())>=6 and any(len(w.split())<=3 for w in wrong): f.add('slogan')
    if any(norm(w) in rep for w in wrong): f.add('repeated_distractor')
    return f
HEDGE=re.compile(r"\b(is not|are not|cannot|neither|alone|mandatory)\b",re.I)
def stock_index(qs):
    c=defaultdict(set)
    for q in qs:
        if q['interaction']['type']!='choice_single': continue
        a=q['answer']['optionId']
        for o in q['interaction']['options']:
            if o['optionId']!=a: c[' '.join(norm(o['text']).split()[:5])].add(q['questionId'])
    return {k for k,v in c.items() if len(v)>5 and len(k.split())>=5}
def extra2(q,stock):
    f=set()
    if q['interaction']['type']!='choice_single': return f
    a=q['answer']['optionId']; o=q['interaction']['options']
    key=[x['text'] for x in o if x['optionId']==a][0]; wrong=[x['text'] for x in o if x['optionId']!=a]
    pre=Counter(' '.join(norm(w).split()[:3]) for w in wrong)
    if pre.most_common(1)[0][1]>=2: f.add('shared_prefix')
    if any(' '.join(norm(w).split()[:5]) in stock for w in wrong): f.add('stock_phrase')
    if sum(bool(HEDGE.search(w)) for w in wrong)>=2 and not HEDGE.search(key): f.add('hedge_distractor')
    return f
def stock_distractor(q):
    if q['interaction']['type']!='choice_single' or re.search(r'\b(parameters?|settings?)\b',q['prompt'],re.I): return False
    a=q['answer']['optionId']; o=q['interaction']['options']
    ctx=(q['prompt']+' '+[x['text'] for x in o if x['optionId']==a][0]).lower()
    return any(m.group(0).lower() not in ctx for x in o if x['optionId']!=a for m in STOCK.finditer(x['text']))
def share(qs):
    by=defaultdict(lambda:[0,0,0])
    for q in qs:
        if q['interaction']['type']!='choice_single': continue
        a=q['answer']['optionId']; L={x['optionId']:len(x['text']) for x in q['interaction']['options']}
        u=unit_of(q); by[u][0]+=1; by[u][1]+=L[a]==max(L.values()) and list(L.values()).count(L[a])==1; by[u][2]+=L[a]==min(L.values()) and list(L.values()).count(L[a])==1
    for u in sorted(by): n,l,sh=by[u]; print(u,f'longest {l/n:.0%} shortest {sh/n:.0%}','<-- over 30%' if l/n>.3 or sh/n>.3 else '')
def all_flags(qs):
    rep=repeated_index(qs); stock=stock_index(qs)
    r3=lambda q:(flags2(q)|flags3(q)|({'stock_distractor'} if stock_distractor(q) else set())) if ROUND3 else set()
    return {q['questionId']:(base_flags(q)|extra(q,rep)|extra2(q,stock)|r3(q)) for q in qs}
def main():
    cmd=sys.argv[1] if len(sys.argv)>1 else 'scan'; qs=load(TRACK)
    if cmd=='share': return share(qs)
    F=all_flags(qs)
    pre=[a for a in sys.argv[2:] if not a.startswith('-')]
    sel=[q for q in qs if not pre or any(unit_of(q).startswith(p) for p in pre)]
    if cmd=='scan':
        by=defaultdict(lambda:[0,0]); c=Counter()
        for q in sel:
            u=unit_of(q); by[u][0]+=1
            if F[q['questionId']]:
                by[u][1]+=1
                for x in F[q['questionId']]: c[x]+=1
        for u in sorted(by): print(u,by[u][1],'/',by[u][0])
        n=len(sel); d=sum(1 for q in sel if F[q['questionId']])
        print('TOTAL',d,'/',n,f'{d/n:.1%}'); print(dict(c.most_common()))
    else:
        for q in sel:
            f=F[q['questionId']]
            if not f: continue
            if cmd=='list': print(q['questionId'],sorted(f)); continue
            a=q['answer']['optionId']; o=q['interaction']['options']
            ml=sorted(len(x['text']) for x in o if x['optionId']!=a)
            print(q['questionId'][-10:],sorted(f),'key<%d'%int(1.3*ml[-1]-0.01 if ml else 0))
            print('  Q:',q['prompt'])
            for x in o: print('  ','*' if x['optionId']==a else ' ',len(x['text']),x['text'])
            if '-m' in sys.argv:
                for m in q['feedback'].get('messages',[]): print('     ~',m['targetId'],m['text'])
if __name__=='__main__': main()
