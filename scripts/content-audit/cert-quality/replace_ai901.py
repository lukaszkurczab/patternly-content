"""Replace specific authored AI-901 questions (identified by unit and old number) with new questions under fresh IDs (Qnnn -> Q1nn).
Usage: python3 replace_ai901.py <repo root> <module...>; modules define U={unitId:[dict(o=old number,p,c,w,r,m,s,b,t)]}."""
import json,glob,os,sys,importlib.util
root=sys.argv[1]; U={}
for m in sys.argv[2:]:
    spec=importlib.util.spec_from_file_location('m',m); mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); U.update(mod.U)
files={os.path.basename(f)[:-5]:f for f in glob.glob(os.path.join(root,'content/microsoft-azure-ai-fundamentals-ai-901/*/*.json'))}
for ui,(unit,items) in enumerate(sorted(U.items())):
    f=files[unit]; qs=json.load(open(f)); out=[]
    byold={it['o']:it for it in items}
    for q in qs:
        num=int(q['questionId'].rsplit('Q',1)[1])
        if num not in byold: out.append(q); continue
        it=byold[num]; new=f"{unit}-Q{100+num:03d}"
        assert new not in {x['questionId'] for x in qs}, new
        pos=(ui+num*3)%4
        texts=[w[0] for w in it['w']]; texts.insert(pos,it['c']); ids='abcd'
        msgs=[]; wi=0
        for i in range(4):
            if i==pos: continue
            msgs.append({'kind':'wrong_option','targetId':ids[i],'text':it['w'][wi][1]}); wi+=1
        out.append({'answer':{'optionId':ids[pos],'type':'choice_single'},'constraints':['Choose one answer.'],'difficulty':None,
          'feedback':{'details':{'mechanismOrProperty':it['m'],'scenarioApplication':it['s'],'boundaryOrTradeoff':it['b'],'errorCorrection':' '.join(m['text'] for m in msgs),'transfer':it['t'],'url':q['feedback']['details']['url']},
                      'messages':msgs,'reason':it['r'],'type':'choice_single'},
          'interaction':{'options':[{'optionId':ids[i],'text':t} for i,t in enumerate(texts)],'scoringMethod':'exact_selected_set','type':'choice_single'},
          'mentalUnitId':q['mentalUnitId'],'nodeId':q['nodeId'],'prompt':it['p'],'questionId':new,'sourceRefs':q['sourceRefs'],'trackId':q['trackId']})
        print('replaced',q['questionId'],'->',new)
    open(f,'w').write(json.dumps(out,sort_keys=True,separators=(',',':'),ensure_ascii=False))
