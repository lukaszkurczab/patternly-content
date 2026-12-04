"""One-off (merged in #17): replace 21 weak AI-901 N03 distractors. Usage: python3 fix_n03_distractors.py <root>"""
import json,glob,sys,os
root=sys.argv[1]
F=[
('AI901-N03-B02-Q103',"An image-generation model that draws each article as a picture.","A speech-to-text model that transcribes each article first.","Transcription applies to audio and does not measure semantic similarity."),
('AI901-N03-B02-Q108',"Whether the FAQ bot should switch to an image-generation model.","Whether to add a second reasoning model to check answers.","Adding another reasoning step increases latency and cost further."),
('AI901-N03-B05-Q103',"A random product description, because the model must mention products.","A short weather answer followed by a product suggestion.","Answering the off-topic question still breaks the stated scope."),
('AI901-N03-B06-Q106',"Paste the email twice so the model pays more attention to it.","Put the email in the system message so it is clearly separate.","System-message content is treated as trusted instruction, which is the opposite of what untrusted data needs."),
('AI901-N03-B06-Q106',"Translate the email into another language first.","Shorten the email so it contains fewer sentences to follow.","Shorter data can still contain instructions; the problem is the missing separation."),
('AI901-N03-B07-Q106',"Whether the system message is written in uppercase.","Whether the system message tells the model to cite sources.","A citation rule cannot help if the passage never reached the model."),
('AI901-N03-B07-Q109',"The production deployment uses a randomly different model each time.","Production uses a higher temperature than testing.","Temperature changes variation, not whether new-product facts are available."),
('AI901-N03-B09-Q101',"The model card URL, the license, and the catalog version.","The model family name, its version, and the region.","These describe a model; the client still needs the endpoint, credential, and deployment name."),
('AI901-N03-B09-Q101',"The portal URL, the playground session, and a browser cookie.","An API key, the resource group, and the region.","A key can authenticate, but the resource group and region do not identify the endpoint or deployment."),
('AI901-N03-B09-Q102',"In the Azure activity log, which replays previous turns.","In the agent's instructions, updated after each turn.","Instructions are static configuration; a direct model call needs the app to send history."),
('AI901-N03-B11-Q109',"The playground's color theme versus the code editor's theme.","The temperature and max tokens used by the code.","Generation settings do not cause a not-found response."),
('AI901-N03-B11-Q109',"The deployment's billing model versus the playground's.","The system message used by the code.","Prompt content does not affect routing to a deployment."),
('AI901-N03-B12-Q107',"Choosing a font for the booking confirmation message.","Choosing a model with the largest context window.","Context size does not manage the risk of actions."),
('AI901-N03-B12-Q111',"The temperature must be raised so tools are called randomly.","The model must be fine-tuned before it can call tools.","Tool calling is configured, not trained by the team."),
('AI901-N03-B14-Q106',"In the user interface's button color for large refunds.","In a confirmation message the agent shows to the user.","A message informs the user but does not enforce the limit."),
('AI901-N03-B14-Q108',"In the deployment's quota page, which logs tool use.","In the deployment's usage metrics for that hour.","Aggregate metrics do not show which tools a specific run called."),
('AI901-N03-B15-Q101',"Fine-tune a model, build a website, and then add instructions.","Fine-tune a model on sample chats, then add tools.","Fine-tuning is not a prerequisite for a first agent."),
('AI901-N03-B15-Q102',"Add the instruction again in uppercase five times.","Repeat the instruction at the end of every user message.","Repetition rarely fixes the root cause and mixes rules into user content."),
('AI901-N03-B16-Q101',"The playground session URL and a browser cookie.","The agent's ID and an API key for the resource.","The Agent Service requires Entra ID authentication, not API keys."),
('AI901-N03-B03-Q101',"A website that end users can visit to chat with the model.","A copy of the model that runs inside the client application.","The deployment is hosted; clients call it rather than run it."),
('AI901-N03-B04-Q106',"Put the prompt in a screenshot attached to a chat message.","Keep the prompt in a shared document that people copy from.","Manual copying is not versioned with the code that uses it."),
]
n=0
for f in glob.glob(os.path.join(root,'content/microsoft-azure-ai-fundamentals-ai-901/*/*.json')):
    raw=open(f).read(); qs=json.loads(raw); ch=False
    for q in qs:
        for qid,old,new,why in F:
            if q['questionId']!=qid: continue
            o=[o for o in q['interaction']['options'] if o['text']==old]; assert o,(qid,old)
            o[0]['text']=new
            for m in q['feedback']['messages']:
                if m['targetId']==o[0]['optionId']: m['text']=why
            n+=1; ch=True
    if ch: open(f,'w').write(json.dumps(qs,sort_keys=True,separators=(',',':'),ensure_ascii=False)+('\n' if raw.endswith('\n') else ''))
print('fixed',n,'of',len(F))
