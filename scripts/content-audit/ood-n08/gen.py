# Generates content/object-oriented-design-interview/.../OOD-N08-BUU.json from a unit module.
# usage (from the repo root): python3 scripts/content-audit/ood-n08/gen.py b07_final 07 [first_id_number]
# Each module holds Q = [(prompt, key, [3 wrong], [3 messages], reason, [5 details], difficulty)];
# new ids are ood-n08-bUU-i019.. and key option ids n08bUU_iNNN_fix.
import json,sys
import os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import importlib
from jsonfmt import detect,dump
mod,unit=sys.argv[1],sys.argv[2]          # e.g. b07_final 07
start=int(sys.argv[3]) if len(sys.argv)>3 else 19
Q=importlib.import_module(mod).Q
f=f'content/object-oriented-design-interview/concurrency_thread_safety_resources_and_failure_handling/OOD-N08-B{unit}.json'
raw=open(f).read(); fmt=detect(raw); old=json.loads(raw); tpl=old[0]; assert len(Q)==len(old),(len(Q),len(old))
new=[];mapping={}
for n,(p,k,w,m,r,d,diff) in enumerate(Q):
    num=start+n; qid=f'ood-n08-b{unit}-i{num:03d}'; mapping[old[n]['questionId']]=qid
    keyid=f'n08b{unit}_i{num:03d}_fix'; wids=[f'n08b{unit}_i{num:03d}_w{j+1}' for j in range(3)]
    opts=[(keyid,k)]+list(zip(wids,w)); pos=n%4; opts=opts[1:1+pos]+[opts[0]]+opts[1+pos:]
    q={k2:v for k2,v in tpl.items() if k2 not in('questionId','prompt','interaction','answer','feedback','difficulty')}
    q.update(questionId=qid,prompt=p,difficulty=diff,answer={'optionId':keyid,'type':'choice_single'},
      interaction={'options':[{'optionId':a,'text':b} for a,b in opts],'scoringMethod':tpl['interaction']['scoringMethod'],'type':'choice_single'},
      feedback={'details':dict(zip(['mechanismOrProperty','scenarioApplication','errorCorrection','boundaryOrTradeoff','transfer'],d)),
                'messages':[{'kind':'wrong_option','targetId':wi,'text':mi} for wi,mi in zip(wids,m)],'reason':r,'type':'choice_single'})
    new.append(q)
open(f,'w').write(dump(new,fmt)); json.dump(mapping,open(f'{os.environ.get('N08_MAPDIR','/tmp')}/map_b{unit}.json','w'),indent=0); print(len(new))
