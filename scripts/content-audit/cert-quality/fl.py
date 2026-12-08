"""Full-rule scan for one certification bank (default: GCP ACE), round 3 (2026-12).
Combines flags.py with the rules a rule-only scan used to miss (see the AI-901 independent sample, 2026-12-04):
  punct_mismatch     key ends with different punctuation than the distractors (e.g. key has a final '.', distractors do not)
  len_long           key is the longest option and >= 1.3x the second-longest
  len_short          key is the shortest option and <= 0.75x the second-shortest
  absolute_multi     >= 2 distractors contain always/never/every/only/any/all/none/etc. and the key does not
  slogan             a distractor is <= 3 words while the key has >= 6 words (slogan-like hint)
  repeated_distractor the same distractor text is used in >= 3 different questions of the bank
                     (exception, 2026-12-05: a bare Google Cloud product name, <= 4 words and no verb, is not counted
                     when the key is also a bare product name; "which product?" questions reuse product names by design)
  short_key_feedback a wrong-option message is shorter than 8 words or repeated inside the question
  shared_prefix      >= 2 distractors start with the same 3 words (e.g. 'X alone, because')
  stock_phrase       a distractor's first 5 words recur in > 5 questions of the bank
  hedge_distractor   >= 2 distractors use is not/cannot/neither/alone/mandatory while the key does not
  flags.py round 3 (2026-12-05, AI-901 second sample): abs3_cue (wider absolute/hedge list), common_prefix (>=3 distractors
  open with the same two words, key does not), feedback_mismatch (message names receipt while option says invoice, etc.),
  short_reason (reason <= 4 words), plus flags2 (punct_mismatch, length_near, abs2_cue)
  stock_distractor   a distractor names temperature / max tokens / top-p / deployment name while the stem and key do not
                     (stems that ask about a parameter or setting are exempt)
  round 4 (2026-12-05, AI-901 third sample; on by default for AI-901 and GCP ACE, FL_ROUND4=0/1 overrides; same rules as
  tests/helpers/quality-ratchet-detectors.mjs):
  caricature_phrase   a distractor hides/deletes/fakes something or names a nonsense mechanism (time zone, backup, rate itself...)
  distractor_template the same paraphrase family or 4 content words in a row are a distractor in >= 3 questions of the bank
                      (a product or resource name such as 'Compute Engine' or 'service account' counts as one word)
  failure_marker      >= 2 distractors announce their own failure ('without review', 'skip', 'later', 'full access', 'exact', 'same'...)
                      while the key has no such marker; markers used by the stem do not count (round 6; 'exact', 'safely', 'same'
                      also join the absolute_multi word list; on by default for AI-901 only, FL_ROUND6=0/1 overrides;
                      round 7 adds unreviewed, unlabeled, 'without a plan / other checks', 'as given', 'trust that')
  grammar_form_cue    round 7 (with ROUND6): the key is the only noun phrase among imperative options, or the only imperative
                      among noun phrases
  rationale_tail_cue  round 8 (seventh AI-901 sample; on by default for AI-901 only, FL_ROUND8=0/1 overrides): >= 2 distractors end
                      with a justification tail (', since / while / because / as / so that ...') and the key has none, or only the
                      key has one; a key with its own second clause (';', ', which / but / so / then ...', 'unless', 'Yes, / No,')
                      is not judged in the first direction
  repeated_key_motif  round 9 (eighth AI-901 sample; on by default for AI-901 only, FL_ROUND9=0/1 overrides): the same or nearly the
                      same key text in >= 3 questions of the bank (content-word stems of 6 letters; Jaccard or LCS ratio >= 0.6;
                      similar keys are linked into groups and each question of a group of >= 3 is flagged)
  key_only_term       round 10 (ninth AI-901 sample; on by default for AI-901 only, FL_ROUND10=0/1 overrides): a content word (stem of
                      6 letters, words under 4 letters and stop words dropped) is in the key of >= 4 questions of one unit and in none
                      of their distractors ("owner" was in all 12 keys of an accountability unit); each such question is flagged.
                      Round 12 (eleventh sample) adds a bank level: a stem (here 'only' counts) in the key of >= 6 questions of the bank
                      and in distractors of <= 1/5 of that count ('representative' 9 keys / 0 distractors, 'only' 20 / 1)
Caricature mode (06.12.2026, NOT in the ratchet; see caricature.py and caricature-config.json): python3 fl.py caricature scan|list [unit-prefix ...] [--ids file]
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
ROUND4=os.environ.get('FL_ROUND4','1' if TRACK in ('microsoft-azure-ai-fundamentals-ai-901','google-cloud-associate-cloud-engineer') else '0')=='1'
# Round-6 additions (failure_marker, wider absolute words) follow the banks that opted in; FL_ROUND6=0/1 overrides.
ROUND6=os.environ.get('FL_ROUND6','1' if TRACK=='microsoft-azure-ai-fundamentals-ai-901' else '0')=='1'
# Round 8 (seventh AI-901 sample): rationale_tail_cue; FL_ROUND8=0/1 overrides.
ROUND8=os.environ.get('FL_ROUND8','1' if TRACK=='microsoft-azure-ai-fundamentals-ai-901' else '0')=='1'
# Round 9 (eighth AI-901 sample): repeated_key_motif; FL_ROUND9=0/1 overrides.
ROUND9=os.environ.get('FL_ROUND9','1' if TRACK=='microsoft-azure-ai-fundamentals-ai-901' else '0')=='1'
# Round 10 (ninth AI-901 sample): key_only_term; FL_ROUND10=0/1 overrides.
ROUND10=os.environ.get('FL_ROUND10','1' if TRACK=='microsoft-azure-ai-fundamentals-ai-901' else '0')=='1'
def unit_of(q):
    m=q['mentalUnitId']
    return m.split('-',1)[1] if '-' in m else m  # DSA bank ids have no prefix
ABS_WORDS=re.compile(r"\b(always|never|every|only|any|all|none|no|entirely|completely|automatically|guarantee[sd]?|impossible|cannot|must)\b",re.I)
# Round 6 (2026-12-05, fifth AI-901 sample): 'exact', 'safely' and 'same' stood in distractors only; added for the round-4 banks.
if ROUND6: ABS_WORDS=re.compile(ABS_WORDS.pattern[:-4]+r"|exact|exactly|safely|same)\b",re.I)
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
# Bare Google Cloud product name (e.g. 'Cloud Run services', 'A GKE Standard cluster'): <= 4 words, no final punctuation,
# names a product, and every other word is capitalised (part of the name) or a product-shape noun. Keep in step with
# isBareProductName in tests/helpers/quality-ratchet-detectors.mjs.
GCP_PRODUCT=re.compile(r"\b(Cloud|Compute Engine|App Engine|GKE|Google Kubernetes Engine|Kubernetes Engine|BigQuery|Spanner|Firestore|Bigtable|Pub/Sub|Dataflow|Dataproc|Memorystore|Filestore|AlloyDB|Artifact Registry|Batch|Vertex AI|Eventarc|Workflows|Persistent Disk|Hyperdisk|Local SSD|Secret Manager|Agent Platform|Agent Runtime)\b")
SHAPE_WORDS=set("a an service services job jobs function functions cluster clusters pool pools group groups instance instances task tasks node nodes worker standard flexible mode".split())
NOT_NAME=set("use deploy create run migrate enable configure set add grant move store keep put choose select build".split())
def bare_product(t):
    t=t.strip(); w=t.split()
    if not 1<=len(w)<=4 or t[-1:] in '.?!;:,' or not GCP_PRODUCT.search(t) or w[0].lower() in NOT_NAME: return False
    return all(x[0].isupper() or x.lower() in SHAPE_WORDS for x in w)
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
    if any(norm(w) in rep and not (bare_product(w) and bare_product(key)) for w in wrong): f.add('repeated_distractor')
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
# Round 4: keep in step with CARICATURE / TEMPLATE_FAMILIES in tests/helpers/quality-ratchet-detectors.mjs.
CARICATURE=[re.compile(x,re.I) for x in (r"\b(quietly|secretly)\b",r"\bwithout telling\b",r"\bno longer (shown|visible|seen|reported|noticed)\b",
  r"\btime zones?\b",r"\b(sounds?|feels?) (more )?(human|like an? (expert|person))\b",r"\b(for (a )?backup|backed up)\b",
  r"\b(after|until|once) (the |a )?(customers?|users?|patients?|applicants?|employees?) (complain|report)",
  r"\b(rates?|grades?|scores?) (itself|its own|their own)\b|\bwhich (answer|reply|one) it prefers\b",
  r"\b(hide|hides|hiding|delete|deletes|deleting)\b[^.;]*\bso (that )?",r"\b(invent|invents|fabricate|fabricates|pretend|pretends)\b",r"\bto reduce (noise|clutter)\b")]
FAMILIES=[(n,re.compile(a,re.I),re.compile(b,re.I)) for n,a,b in (
  ('image_generation',r"\b(image[- ]generation|generat\w* (an |new )?(images?|pictures?)|redraws?|redrawing|draws? (a |new )?(pictures?|images?))\b",r"\b(image|picture|photo|draw|visual|illustrat)"),
  ('hide',r"\b(hide|hides|hiding)\b",r"\bhid(e|es|ing|den)\b"),('more_tools_backup',r"\b(backup|backed up|more (tools|services))\b",r"\b(backup|more tools|restor\w*|recover\w*|snapshots?|vaults?|disaster|failover|fail over|replicat\w*|retention|soft[- ]delet\w*|deletion|rollback|roll back)\b"),
  ('complaints',r"\bcomplain",r"\bcomplain"),('boolean_field',r"\bboolean\b",r"\bboolean\b"),
  ('self_rating',r"\b(rates?|grades?|scores?|judges?) (itself|its own|their own)\b|\bwhich (answer|reply|one) it prefers\b",r"\bself[- ]"))]
TSTOP=set("a an the of to for and or in on at by with from is are be it its this that so as into each their them they can was were will would should than then your you any all not no".split())
# Product and resource names count as one word, and a possessive 's is dropped, so a 4-gram is a repeated idea and not a
# repeated name (the bare_product exception of repeated_distractor, applied to templates; 2026-12-05). Keep in step with
# TERM_NAMES in tests/helpers/quality-ratchet-detectors.mjs.
# Azure names (AZ-104 round 9, 2026-12-05): products, built-in role names, IPv4 literals and `az` command paths also count as one word.
TERM_NAMES=re.compile(r"\b(compute engine|app engine|cloud (storage|run|sql|dns|nat|router|logging|monitoring|build|functions|armor|interconnect|vpn|shell|scheduler|tasks|cdn|kms|deploy)|google kubernetes engine|kubernetes engine|artifact registry|secret manager|resource manager|vertex ai|pub/sub|(managed|unmanaged) instance groups?|instance templates?|service accounts?|service agents?|(proxy |passthrough )?(network|application) load balancers?|load balancers?|horizontal pod autoscaler|vertical pod autoscaler|cluster autoscaler|node pools?|workload identity( federation)?( pools?)?|identity providers?|control plane|release channels?|(liveness|readiness|startup) probes?|boot disks?|persistent disks?|machine types?|external ip( address(es)?)?|internal ip( address(es)?)?|iam (policy|policies|roles?)|lifecycle rules?|firewall rules?|backend services?|health checks?|dns records?|api quotas?|display names?|access keys?|vpc networks?|subnets?|container images?|storage class(es)?|buckets?|azure (monitor agent|resource graph( explorer)?|backup|site recovery|monitor|files|file sync|policy|bastion|key vault|front door|firewall|load balancer)|data collection rules?|activity[- ]logs?|log analytics( workspaces?)?|(recovery services|backup) vaults?|(vnet|nsg) flow logs?|ip flow verify|next hop|private link services?|private endpoints?|service endpoints?|user delegation (sas( tokens?)?|keys?)|general[- ]purpose v[12]( accounts?)?|change feed|entra id|managed identit(y|ies)|scale[- ](out|in) rules?|enforcement mode|storage (blob|queue|table) data (owner|contributor|reader)|storage file data smb share (elevated )?(contributor|reader)|storage account contributor|virtual machine contributor|user access administrator|\d{1,3}(\.\d{1,3}){3}(/\d{1,2})?|az( [a-z][a-z0-9-]*){1,5}?(?= --|`|[.,;]| (with|for|on|at|in|filtered|to|and|then|so|that|which|from|using)\b|$))\b",re.I)
def collapse_terms(t): return TERM_NAMES.sub(lambda m:re.sub(r"\W+","_",m.group(0).lower()),re.sub(r"['’]s\b"," ",t))
def grams4(t):
    w=[x for x in re.findall(r"[a-z0-9_]+",collapse_terms(t).lower()) if x not in TSTOP]
    return {' '.join(w[i:i+4]) for i in range(len(w)-3)}
def kw(q):
    a=q['answer']['optionId']; o=q['interaction']['options']
    return [x['text'] for x in o if x['optionId']==a][0],[x['text'] for x in o if x['optionId']!=a]
def template_ids(q):
    key,wrong=kw(q); ctx=q['prompt']+' '+key; ids=set()
    for w in wrong:
        ids|={'gram:'+g for g in grams4(w)}
        ids|={'family:'+n for n,p,e in FAMILIES if p.search(w) and not e.search(ctx)}
    return ids
def template_index(qs):
    seen=set(); used=defaultdict(set)
    for q in qs:
        if q['interaction']['type']!='choice_single': continue
        key,_=kw(q); seen|=grams4(q['prompt'])|grams4(key)
        for i in template_ids(q): used[i].add(q['questionId'])
    return {i:v for i,v in used.items() if len(v)>=3 and not (i.startswith('gram:') and i[5:] in seen)}
# Round 6: keep in step with FAILURE_MARKERS / hasFailureMarkerCue in tests/helpers/quality-ratchet-detectors.mjs.
# Round 7 (sixth AI-901 sample): unreviewed, unlabeled, without a plan / other checks / individual labels, as given, trust that.
FAILURE=re.compile(r"\bwithout (a |any |other |individual )?(review|reviewing|reviews|checks?|checking|comparing|testing|plans?|labels?|labeling)\b|\bunreviewed\b|\bunlabell?ed\b|\bas given\b|\btrust(s|ed|ing)? that\b|\bskip(s|ped|ping)?\b|\blater\b|\bafter launch\b|\bno other controls?\b|\bfull access\b|\bexact(ly)?\b|\bsafely\b|\bsame\b|\bignor(e|es|ed|ing)\b|\bassum(e|es|ed|ing)\b|\bby hand\b|\band hope\b",re.I)
def fmarks(t): return {m.group(0).lower() for m in FAILURE.finditer(t)}
def failure_marker(q):
    key,wrong=kw(q); stem=fmarks(q['prompt'])
    return not fmarks(key) and sum(1 for w in wrong if fmarks(w)-stem)>=2
# Round 7: grammar_form_cue, keep in step with hasGrammarFormCue in tests/helpers/quality-ratchet-detectors.mjs.
IMPERATIVES=set("use ask add keep compare switch send show run choose raise remove store treat rely read retry fine-tune pick increase let move tell check assign encrypt have retrain shorten write create put give set turn assume generate make delete convert wait transcribe define allow translate split regenerate evaluate describe repeat require disclose fill reject poll include restart redact rewrite deploy copy strip validate confirm resend re-run discard submit provide auto-approve classify train collect retrieve restrict place trim drop redeploy clarify mention offer disable infer upload say resize encode replace optimize ignore build stop combine insert improve analyze share start enable summarize monitor obfuscate anonymize sort leave refuse attach inspect load try find render recalibrate release reuse instruct restore attribute hold sharpen continue recommend withhold abstain decline auto-remove grant serve identify explain follow respond provision reevaluate obtain verify locate look decide protect approve rebuild extend simplify specify tokenize correct pause calibrate get prefer open configure do parse separate ship download decode rename bind publish hard-code wrap escalate avoid".split())
DUAL_USE=set("lower batch back test record log mask label cache report review search return answer match count display flag queue segment spot map fix track change update support limit name state list hash close estimate export post filter cut call ground trust route apply mark direct echo document process request plan schedule stream index link tag rate score group design scope target sample host access need".split())
DETERMINERS=set("the a an each every it them its their all this that these those only both your more fewer less one two any".split())
def form(t):
    w=[re.sub(r'[^a-z0-9-]','',x) for x in t.lower().split()]+['','']
    if w[0] in IMPERATIVES: return 'verb'
    if w[0] in DUAL_USE: return 'verb' if w[1] in DETERMINERS else 'ambiguous'
    return 'noun'
def grammar_form_cue(q):
    key,wrong=kw(q); f=[form(w) for w in wrong]; k=form(key)
    if k=='ambiguous' or 'ambiguous' in f: return False
    return len(set(f))==1 and k!=f[0]
# Round 8: rationale_tail_cue, keep in step with hasRationaleTailCue in tests/helpers/quality-ratchet-detectors.mjs.
RATIONALE_TAIL=re.compile(r",\s+(?:since|while|because|so that|as(?=(?:\s+[\w'-]+){0,3}?\s+(?:is|are|was|were|has|have|uses?|needs?|requested|asked|does|do|can|will|keeps?|makes?)\b))\b",re.I)
KEY_CLAUSE=re.compile(r";|,\s+(?:which|who|so|but|then|unless|not|with|without|combined|possibly|judged|about|plus|a|an)\b|\bunless\b|^(?:yes|no)\b[,.]",re.I)
def rationale_tail_cue(q):
    key,wrong=kw(q); tails=sum(1 for w in wrong if RATIONALE_TAIL.search(w))
    if RATIONALE_TAIL.search(key): return tails==0
    return tails>=2 and not KEY_CLAUSE.search(key)
# Round 9: repeated_key_motif, keep in step with buildKeyMotifIndex / keySimilarity in tests/helpers/quality-ratchet-detectors.mjs.
KEY_STOP=set("a an the of to for and or in on at by with from is are be it its this that so as into each their them they can which then".split())
def key_stems(t): return [w[:6] for w in re.findall(r"[a-z0-9]+",t.lower()) if w not in KEY_STOP]
def lcs_len(a,b):
    p=[0]*(len(b)+1)
    for x in a:
        c=[0]
        for j,y in enumerate(b): c.append(p[j]+1 if x==y else max(p[j+1],c[j]))
        p=c
    return p[-1]
def stem_sim(a,b):
    if len(a)<2 or len(b)<2: return 0
    return max(len(set(a)&set(b))/len(set(a)|set(b)),2*lcs_len(a,b)/(len(a)+len(b)))
def key_motif_index(qs):
    s=[q for q in qs if q['interaction']['type']=='choice_single']; st=[key_stems(kw(q)[0]) for q in s]; par=list(range(len(s)))
    def find(i):
        while par[i]!=i: par[i]=par[par[i]]; i=par[i]
        return i
    by=defaultdict(list)
    for i,l in enumerate(st):
        for x in set(l): by[x].append(i)
    for i,l in enumerate(st):
        for j in {j for x in set(l) for j in by[x] if j>i}:
            if stem_sim(l,st[j])>=0.6: par[find(i)]=find(j)
    g=defaultdict(set)
    for i,q in enumerate(s): g[find(i)].add(q['questionId'])
    return {x for m in g.values() if len(m)>=3 for x in m}
# Round 10: key_only_term, keep in step with buildKeyOnlyTermIndex / termStems in tests/helpers/quality-ratchet-detectors.mjs.
TERM_STOP=KEY_STOP|set("not no only when what how who than more less also such use uses used using make makes after before about other while just one two any all both same does do has have was were will would should could may might must your you our we".split())
def term_stems(t): return {w[:6] for w in re.findall(r"[a-z0-9]+",t.lower()) if len(w)>=4 and w not in TERM_STOP}
BANK_TERM_STOP=TERM_STOP-{'only'}
def bank_term_stems(t): return {w[:6] for w in re.findall(r"[a-z0-9]+",t.lower()) if len(w)>=4 and w not in BANK_TERM_STOP}
def key_only_term_index(qs):
    g=defaultdict(set)
    for q in qs:
        if q['interaction']['type']!='choice_single': continue
        key,wrong=kw(q); dis=set().union(*[term_stems(w) for w in wrong])
        for x in term_stems(key)-dis: g[(q['mentalUnitId'],x)].add(q['questionId'])
    out=defaultdict(set)
    for (u,x),ids in g.items():
        if len(ids)>=4:
            for i in ids: out[i].add(x)
    # Bank level (eleventh AI-901 sample): stem in the key of >= 6 questions of the bank and in distractors of <= 1/5 of that count;
    # 'only' counts here. Keep in step with bankKeyTermCounts in tests/helpers/quality-ratchet-detectors.mjs.
    K,D,KO=defaultdict(set),defaultdict(set),defaultdict(set)
    for q in qs:
        if q['interaction']['type']!='choice_single': continue
        key,wrong=kw(q); ks=bank_term_stems(key); ds=set().union(*[bank_term_stems(w) for w in wrong])
        for x in ks: K[x].add(q['questionId'])
        for x in ds: D[x].add(q['questionId'])
        for x in ks-ds: KO[x].add(q['questionId'])
    for x,ids in K.items():
        if len(ids)>=6 and len(D[x])<=len(ids)/5:
            for i in KO[x]: out[i].add(x)
    return out
def round4(q,tidx):
    f=set()
    if q['interaction']['type']!='choice_single': return f
    key,wrong=kw(q); ctx=q['prompt']+' '+key
    if any(p.search(w) and not p.search(ctx) for w in wrong for p in CARICATURE): f.add('caricature_phrase')
    if template_ids(q)&set(tidx): f.add('distractor_template')
    if ROUND6 and failure_marker(q): f.add('failure_marker')
    if ROUND6 and grammar_form_cue(q): f.add('grammar_form_cue')
    if ROUND8 and rationale_tail_cue(q): f.add('rationale_tail_cue')
    return f
def share(qs):
    by=defaultdict(lambda:[0,0,0])
    for q in qs:
        if q['interaction']['type']!='choice_single': continue
        a=q['answer']['optionId']; L={x['optionId']:len(x['text']) for x in q['interaction']['options']}
        u=unit_of(q); by[u][0]+=1; by[u][1]+=L[a]==max(L.values()) and list(L.values()).count(L[a])==1; by[u][2]+=L[a]==min(L.values()) and list(L.values()).count(L[a])==1
    for u in sorted(by): n,l,sh=by[u]; print(u,f'longest {l/n:.0%} shortest {sh/n:.0%}','<-- over 30%' if l/n>.3 or sh/n>.3 else '')
def all_flags(qs):
    rep=repeated_index(qs); stock=stock_index(qs); tidx=template_index(qs) if ROUND4 else {}
    r3=lambda q:(flags2(q)|flags3(q)|({'stock_distractor'} if stock_distractor(q) else set())) if ROUND3 else set()
    r4=lambda q:round4(q,tidx) if ROUND4 else set()
    kidx=key_motif_index(qs) if ROUND9 else set()
    tidx10=key_only_term_index(qs) if ROUND10 else {}
    return {q['questionId']:(base_flags(q)|extra(q,rep)|extra2(q,stock)|r3(q)|r4(q)|({'repeated_key_motif'} if q['questionId'] in kidx else set())|({'key_only_term'} if q['questionId'] in tidx10 else set())) for q in qs}
def main():
    cmd=sys.argv[1] if len(sys.argv)>1 else 'scan'; qs=load(TRACK)
    if cmd=='share': return share(qs)
    if cmd=='caricature':  # separate mode, not part of the ratchet: python3 fl.py caricature [scan|list] [unit-prefix ...] [--ids file]
        import caricature; sys.argv=[sys.argv[0]]+(sys.argv[2:] or ['scan']); os.environ['TRACK']=TRACK; return caricature.main()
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
