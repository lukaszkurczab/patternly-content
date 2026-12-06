"""Caricature-distractor detector (2026-12-06, owner decision: caricature distractors must be caught mechanically).

Rule-based (no paid API or model). Phrase dictionaries live in caricature-config.json ("default" + "banks.<trackId>"), not in code.
A hit is (questionId, rule, option letter, fragment). Rules:
  do_nothing       distractor says: accept the delay / leave as is / do nothing / ignore the error / wait ...        (high)
  retry_same       retry the same thing until it works / restart repeatedly / loop forever                          (high)
  failure_marker   failure marker inside the option: "and nothing else", "leave out the limits", "mark as complete",
                   "treat the save as proof", "for a later sprint", "a week later" ...                              (high)
  caricature_action screenshot / random or guessed value / hide / most frequent value from the past / cheapest ...  (high)
  stem_conflict    the stem states an explicit requirement and an option breaks it (interactive vs batch, manual
                   approval vs automatic, "must be blocked" vs "still created") - pairs in the config               (high)
  off_topic        pricing tier / programming language / region closest ... in a distractor, absent from stem+key   (low)
  stem_gives_answer the key repeats most of the stem's own words (the stem hands over the answer)                   (low)
  repeated_idea    the same distractor idea (4-gram of content words) in >= 3 questions of the bank                 (low)
A phrase that the stem or the key itself contains is never counted against a distractor.
Question level: HIGH = >= 2 distractors with high-confidence hits, or one high-confidence hit plus a stem_conflict /
stem_gives_answer hit; MED = exactly one distractor with a high-confidence hit; LOW = only low-confidence rules. (Mirrors the 06.12 Fable rule: WADA needs >= 2 of 3 distractors.)
Usage (QROOT=<checkout root>, TRACK=<trackId>):
  python3 caricature.py scan  [--json out.json] [--ids out.txt]   per-unit counts, per-rule counts, ID list
  python3 caricature.py file questions.json                       JSON levels for a list of question objects (tests)
  python3 caricature.py list  [unit-prefix ...]                   one line per flagged question: id, level, rules, fragments
"""
import os,re,sys,json
from collections import Counter,defaultdict
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('QROOT',os.path.abspath(os.path.join(os.path.dirname(__file__),'../../..')))
from dump import load
HERE=os.path.dirname(os.path.abspath(__file__))
STOP=set("a an the of to for and or in on at by with from is are be it its this that so as into each their them they can was were will would should than then your you any all not no only more most also which what who whom whose when where there here has have had do does did if but".split())

def load_config(track,path=None):
    cfg=json.load(open(path or os.path.join(HERE,'caricature-config.json')))
    d=cfg['default']; b=cfg.get('banks',{}).get(track,{})
    rules={}
    bo=b.get('distractor_rules',{})
    for name,spec in d['distractor_rules'].items():
        pats=list(bo.get(name,{}).get('patterns',spec['patterns']))+list(bo.get(name,{}).get('extra_patterns',[]))
        rules[name]=(spec['conf'],[re.compile(p,re.I) for p in pats])
    for name,spec in bo.items():  # rules that exist only for this bank
        if name not in rules: rules[name]=(spec['conf'],[re.compile(p,re.I) for p in spec['patterns']])
    off=d['off_topic_terms']; off_pats=list(off['patterns'])+list(b.get('off_topic_terms',{}).get('patterns',[]))
    pairs=list(d['stem_conflicts']['pairs'])+list(b.get('stem_conflicts',{}).get('pairs',[]))
    return {'rules':rules,'off':[re.compile(p,re.I) for p in off_pats],
            'pairs':[(re.compile(p['stem'],re.I),re.compile(p['option'],re.I)) for p in pairs],
            'sga':{**d['stem_gives_answer'],**b.get('stem_gives_answer',{})},'rep':{**d['repeated_idea'],**b.get('repeated_idea',{})}}

def kw(q):
    a=q['answer']['optionId']; o=q['interaction']['options']
    return [x for x in o if x['optionId']==a][0],[x for x in o if x['optionId']!=a]
def letter(q,opt): return chr(97+[x['optionId'] for x in q['interaction']['options']].index(opt['optionId']))
def stems(t): return {w[:5] for w in re.findall(r"[a-z]{3,}",t.lower()) if w not in STOP}
def ngrams(t,n=4):
    w=[x[:6] for x in re.findall(r"[a-z0-9]+",t.lower()) if x not in STOP]
    return {' '.join(w[i:i+n]) for i in range(len(w)-n+1)}

CLI=re.compile(r"^\s*(az|kubectl|gcloud|gsutil|bq|aws|npm|git)\s|^\s*[A-Z][a-z]+-[A-Z][A-Za-z]+\b|^\s*`")
def idea_index(qs,cfg):
    """4-grams of content words that appear in a distractor of >= N questions but in neither the stem nor the key of those questions."""
    used=defaultdict(set); seen=set()
    for q in qs:
        if q['interaction']['type']!='choice_single': continue
        key,wrong=kw(q); seen|=ngrams(q['prompt'])|ngrams(key['text'])
        for w in wrong:
            if CLI.match(w['text']): continue
            for g in ngrams(w['text']): used[g].add(q['questionId'])
    n=cfg['rep']['min_questions']
    return {g:v for g,v in used.items() if len(v)>=n and g not in seen}

def hits(q,cfg,idx):
    """List of (rule,conf,option letter or '-',fragment)."""
    if q['interaction']['type']!='choice_single': return []
    key,wrong=kw(q); ctx=q['prompt']+' '+key['text']; out=[]
    for w in wrong:
        L=letter(q,w); t=w['text']
        for rule,(conf,pats) in cfg['rules'].items():
            for p in pats:
                m=p.search(t)
                if m and not p.search(ctx): out.append((rule,conf,L,m.group(0))); break
        for p in cfg['off']:
            m=p.search(t)
            if m and not p.search(ctx): out.append(('off_topic','low',L,m.group(0))); break
        for sp,op in cfg['pairs']:
            m=op.search(t)
            if sp.search(q['prompt']) and m and not op.search(ctx): out.append(('stem_conflict','high',L,m.group(0))); break
        g=ngrams(t)&set(idx)
        if g: out.append(('repeated_idea','low',L,sorted(g)[0]))
    ks=stems(key['text']); ps=stems(q['prompt'])
    if len(ks)>=cfg['sga']['min_key_words'] and len(ks&ps)/len(ks)>=cfg['sga']['min_overlap']: out.append(('stem_gives_answer','low','-',f"{len(ks&ps)}/{len(ks)} key words in stem"))
    return out

def level(h):
    high_opts={x[2] for x in h if x[1]=='high' and x[0]!='stem_conflict'}|{x[2] for x in h if x[0]=='stem_conflict'}
    stemrule=any(x[0] in('stem_conflict','stem_gives_answer') for x in h)
    if len(high_opts-{'-'})>=2 or (high_opts-{'-'} and stemrule): return 'HIGH'
    if high_opts-{'-'}: return 'MED'
    return 'LOW' if h else ''

def scan(qs,track,cfg_path=None):
    cfg=load_config(track,cfg_path); idx=idea_index(qs,cfg)
    res={}
    for q in qs:
        h=hits(q,cfg,idx); lv=level(h)
        if lv: res[q['questionId']]=(lv,h)
    return res

def unit_of(q):
    m=q['mentalUnitId']
    return m.split('-',1)[1] if '-' in m else m  # DSA bank ids have no prefix
def main():
    cmd=sys.argv[1] if len(sys.argv)>1 else 'scan'
    track=os.environ.get('TRACK','google-cloud-associate-cloud-engineer')
    if cmd=='file':  # python3 caricature.py file questions.json -> JSON {questionId: [level, hits]} (used by the test)
        qs=json.load(open(sys.argv[2])); print(json.dumps(scan(qs,track))); return
    qs=load(track)
    args=[a for a in sys.argv[2:] if not a.startswith('--')]
    res=scan(qs,track)
    if cmd=='list':
        for q in qs:
            r=res.get(q['questionId'])
            if r and (not args or any(unit_of(q).startswith(p) for p in args)): print(q['questionId'],r[0],';'.join(f"{x[0]}[{x[2]}]:{x[3]}" for x in r[1]))
        return
    by=defaultdict(lambda:[0,0,0,0]); rules=Counter()
    for q in qs:
        u=unit_of(q); by[u][0]+=1; r=res.get(q['questionId'])
        if r:
            by[u]['HIGH MED LOW'.split().index(r[0])+1]+=1
            for x in {y[0] for y in r[1]}: rules[x]+=1
    for u in sorted(by): print(u,'HIGH',by[u][1],'MED',by[u][2],'LOW',by[u][3],'/',by[u][0])
    n=len(qs); hi=sum(1 for v in res.values() if v[0]=='HIGH')
    med=sum(1 for v in res.values() if v[0]=='MED'); print('TOTAL',len(res),'/',n,f'HIGH {hi} ({hi/n:.1%}) MED {med} LOW {len(res)-hi-med}'); print(dict(rules.most_common()))
    if '--ids' in sys.argv:
        out=sys.argv[sys.argv.index('--ids')+1]
        with open(out,'w') as f:
            for qid in sorted(res): f.write(f"{qid} {res[qid][0]} "+';'.join(f"{x[0]}[{x[2]}]:{x[3]}" for x in res[qid][1])+'\n')
if __name__=='__main__': main()
