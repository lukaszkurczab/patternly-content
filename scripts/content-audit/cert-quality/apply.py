"""Replace AI-901 template questions with authored ones under fresh IDs (Q0nn -> Q1nn).
Usage: python3 apply.py <content repo root> <unit modules and patch modules...>
Modules define U={unitId:[dict(p,c,w=[(text,why)x3],r,m,s,b,t)]} and optionally P={(unitId,index1):changes}.
errorCorrection is built from the three wrong-option reasons. Afterwards remap config/tracks IDs and refresh the audit state."""
import json,glob,os,sys,importlib.util
root=sys.argv[1]
U={}; PP=[]
for m in sys.argv[2:]:
    spec=importlib.util.spec_from_file_location(os.path.basename(m)[:-3],m); mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); U.update(getattr(mod,'U',{})); PP.append(getattr(mod,'P',{}))
for P in PP:
    for (u,i),ch in P.items(): U[u][i-1].update(ch)
def is_template(q): return ' must address ' in q['prompt'] and 'The team has a clear requirement' in q['prompt']
files={}
for f in glob.glob(os.path.join(root,'content/microsoft-azure-ai-fundamentals-ai-901/*/*.json')):
    files[os.path.basename(f)[:-5]]=f
report=[]
for ui,(unit,items) in enumerate(sorted(U.items())):
    f=files[unit]; qs=json.load(open(f))
    tmpl=[q for q in qs if is_template(q)]
    assert len(tmpl)<=len(items), (unit,len(tmpl),len(items))
    items=items[:len(tmpl)]
    out=[]; k=0
    for q in qs:
        if not is_template(q): out.append(q); continue
        it=items[k]; k+=1
        old=q['questionId']; num=int(old.rsplit('Q',1)[1]); new=f"{unit}-Q{100+num:03d}"
        pos=(ui+num*3)%4
        texts=[w[0] for w in it['w']]; texts.insert(pos,it['c'])
        ids='abcd'; opts=[{'optionId':ids[i],'text':t} for i,t in enumerate(texts)]
        msgs=[]; wi=0
        for i in range(4):
            if i==pos: continue
            msgs.append({'kind':'wrong_option','targetId':ids[i],'text':it['w'][wi][1]}); wi+=1
        nq={
          'answer':{'optionId':ids[pos],'type':'choice_single'},
          'constraints':['Choose one answer.'],
          'difficulty':None,
          'feedback':{'details':{'mechanismOrProperty':it['m'],'scenarioApplication':it['s'],'boundaryOrTradeoff':it['b'],'errorCorrection':' '.join(m['text'] for m in msgs),'transfer':it['t'],'url':q['feedback']['details']['url']},
                      'messages':msgs,'reason':it['r'],'type':'choice_single'},
          'interaction':{'options':opts,'scoringMethod':'exact_selected_set','type':'choice_single'},
          'mentalUnitId':q['mentalUnitId'],'nodeId':q['nodeId'],'prompt':it['p'],'questionId':new,
          'sourceRefs':q['sourceRefs'],'trackId':q['trackId']}
        out.append(nq)
        L=[len(t) for t in texts]; ratio=L[pos]/max(l for i,l in enumerate(L) if i!=pos)
        report.append((new,old,round(ratio,2)))
    # write in same single-line style as original
    open(f,'w').write(json.dumps(out,sort_keys=True,separators=(',',':'),ensure_ascii=False))
for r in report:
    if r[2]>1.25: print('LONG-CORRECT',r)
print('replaced',len(report))
