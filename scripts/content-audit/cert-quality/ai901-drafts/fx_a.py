def Q(o,p,c,w,r,m,s,b,t): return dict(o=o,p=p,c=c,w=w,r=r,m=m,s=s,b=b,t=t)
U={}
U['AI901-N03-B01']=[Q(105,
"A manager must create and manage model deployments on a Foundry resource but does not need to build agents in projects. Which built-in role assignment is the closest fit?",
"Foundry Account Owner on the Foundry resource, because it can manage models.",
[("Foundry User on the Foundry resource, because it includes the actions to manage models.","Foundry User grants data actions for building with models that are already deployed; it does not manage models."),
 ("Foundry Project Manager on the project, because it includes the actions to manage models.","Project Manager manages projects, publishes agents, and assigns the Foundry User role, but it does not manage models."),
 ("Foundry Agent Consumer on the project, because it includes the actions to deploy models.","Agent Consumer only lets a principal call agent endpoints; it cannot create or change deployments.")],
"Foundry Account Owner is the built-in role that manages the resource and its models without granting build rights in projects.",
"Foundry built-in roles separate management of the resource and its models from building in a project and from calling agent endpoints.",
"The manager gets Foundry Account Owner on the resource and, if they also need to build, an extra Foundry User assignment.",
"Foundry Owner would also work but adds data-plane build rights the manager does not need.",
"Match the role to the action: manage models, build in projects, or only consume agents.")]
