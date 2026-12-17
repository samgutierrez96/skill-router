// Isolated Router adapter. No browser/model/network operation at module import.
// The existing app-server host injects its permission-aware direct MCP caller.
import {createHash} from 'node:crypto';

const tools = new Set(['get_agent','start_agent','get_session','send_session_message']);

export class RouterGumloopPilot {
  constructor({shared, call, deployment, sourceRevision, now, wallNow, sleep}) {
    if (deployment?.enabled !== true) throw Error('Gumloop pilot is disabled');
    if (typeof call !== 'function' || !sourceRevision || !deployment.agentId
        || !deployment.modelName || !Number.isInteger(deployment.agentVersion) || !/^[a-f0-9]{64}$/.test(deployment.promptSha256 || '')) throw Error('Verified isolated worker configuration required');
    if (!deployment.workerContract) throw Error('Deployed worker contract required');
    this.shared=shared;this.call=call;this.deployment=structuredClone(deployment);
    this.sourceRevision=sourceRevision;this.workerVerified=false;
    this.coordinator=new shared.GumloopReadCoordinator({call:(name,args)=>this.invoke(name,args),workerContract:deployment.workerContract,now,wallNow,sleep});
  }
  async invoke(name,args) {
    if (!tools.has(name)) throw Error('Tool is outside the read-only pilot');
    return this.call(name,args);
  }
  prepare(input) { return this.shared.buildReadJob(input,this.deployment.workerContract); }
  lookup(input,{reuse=null,sourceRevision=this.sourceRevision}={}) {
    const job=this.prepare(input);
    if (sourceRevision !== this.sourceRevision || (reuse && reuse.sourceRevision !== this.sourceRevision)) throw Error('Owning browser source revision changed');
    const cached=this.coordinator.cache.get(job,reuse);
    return cached?{...cached,reused:true}:null;
  }
  async verifyWorker() {
    if (this.workerVerified) return;
    const result=this.shared.unpackMcp(await this.invoke('get_agent',{agent_id:this.deployment.agentId}));
    const agent=result.agent || result;
    const hash=createHash('sha256').update(agent.system_prompt || '').digest('hex');
    if (agent.id !== this.deployment.agentId || agent.version !== this.deployment.agentVersion
        || agent.model_name !== this.deployment.modelName
        || hash !== this.deployment.promptSha256) throw Error('Worker version, model or instructions changed; reconcile its contract before a paid run');
    if (this.deployment.workerContract.automaticInboxDrafts === true &&
        (!agent.system_prompt.includes('ROUTER_INBOX_READ_ONLY_V1') || /no automatic runs/i.test(agent.system_prompt)))
      throw Error('This worker does not permit automatic inbox reads. No job submitted.');
    this.workerVerified=true;
  }
  async read(input,{reuse=null,sourceRevision=this.sourceRevision,...options}={}) {
    // Validate locally before even requesting tool access or agent metadata.
    const job=this.prepare(input);
    if (sourceRevision !== this.sourceRevision || (reuse && reuse.sourceRevision !== this.sourceRevision)) throw Error('Owning browser source revision changed');
    const cached=this.lookup(input,{reuse,sourceRevision});
    if (cached) return cached;
    await this.verifyWorker();
    return this.coordinator.execute(this.deployment.agentId,job,{reuse,...options});
  }
  async wait(sessionId,options={}) { return this.coordinator.wait(sessionId,options); }
}
