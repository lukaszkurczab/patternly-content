"""python3 showflagged.py <unit prefix> -> compact view of flagged questions (stem, key, all options)"""
import sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('QROOT',os.path.abspath(os.path.join(os.path.dirname(__file__),'../../..')))
from dump import load
from flags import flags
pre=sys.argv[1]; lo=sys.argv[2] if len(sys.argv)>2 else ''
for q in load('google-cloud-associate-cloud-engineer'):
    if not q['mentalUnitId'].startswith('GCPACE-'+pre): continue
    f=flags(q)
    if not f: continue
    n=q['questionId'].rsplit('-',1)[1]; u=q['mentalUnitId'][7:]
    a=q['answer']['optionId']
    print(f"{u} {int(n)}. {q['prompt']}")
    for o in q['interaction']['options']:
        print(('  *' if o['optionId']==a else '   ')+o['text'])
