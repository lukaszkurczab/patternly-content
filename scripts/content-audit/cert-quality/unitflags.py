"""Per-unit flag listing. python3 unitflags.py <unit prefix e.g. N18> [-v]"""
import sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('QROOT',os.path.abspath(os.path.join(os.path.dirname(__file__),'../../..')))
from dump import load
from flags import flags
pre=sys.argv[1]; v='-v' in sys.argv
tot=bad=0
for q in load('google-cloud-associate-cloud-engineer'):
    if not q['mentalUnitId'].startswith('GCPACE-'+pre): continue
    tot+=1; f=flags(q)
    if f:
        bad+=1
        if v: print(q['questionId'][-10:],sorted(f))
print(pre,'questions',tot,'flagged',bad)
