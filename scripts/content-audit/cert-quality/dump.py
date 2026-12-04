"""Print a readable sample of a certification bank.
Usage: python3 -I dump.py <trackId> <n> [seed]   (QROOT=<content repo root> to read another checkout)"""
import json,glob,random,sys
import os
root=os.environ.get('QROOT',os.path.abspath(os.path.join(os.path.dirname(__file__),'../../..')))+'/content/'
def load(t):
    out=[]
    for f in sorted(glob.glob(root+t+'/**/*.json',recursive=True)):
        d=json.load(open(f))
        for q in d: q['_file']=f; out.append(q)
    return out
def fmt(q):
    s=[f"### {q['questionId']} [{q['mentalUnitId']}] diff={q.get('difficulty')}"]
    s.append("Q: "+q['prompt'])
    it=q['interaction']
    if it['type'].startswith('choice'):
        for o in it['options']: s.append(f"  {o['optionId']}) {o['text']}")
    else:
        s.append('  '+json.dumps(it)[:800])
    s.append("ANS: "+json.dumps(q['answer']))
    fb=q['feedback']; s.append("REASON: "+str(fb.get('reason')))
    for m in fb.get('messages',[]): s.append(f"  -{m.get('targetId')}: {m['text']}")
    det=fb.get('details',{})
    for k in ['mechanismOrProperty','scenarioApplication','boundaryOrTradeoff','errorCorrection','url']:
        if k in det: s.append(f"  {k}: {det[k]}")
    return '\n'.join(s)
if __name__=='__main__':
    t=sys.argv[1]; n=int(sys.argv[2]); seed=int(sys.argv[3]) if len(sys.argv)>3 else 42
    qs=load(t); random.seed(seed)
    for q in random.sample(qs,n): print(fmt(q)); print()
