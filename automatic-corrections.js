/* Completed edits only. Source ownership and reusable meaning stay server-side. */
(function (root) {
  'use strict';
  class AutomaticCorrections {
    constructor({request, paused = () => false}) {
      this.request = request;
      this.paused = paused;
      this.queue = [];
      this.running = false;
    }
    bind({route, before, onState}) {
      return {route, baseline:before, latest:before, revision:0, onState, pending:false};
    }
    submit(binding, after, {caseOnly = false, evidence = []} = {}) {
      if (after === binding.latest) return;
      binding.latest = after;
      binding.revision += 1;
      binding.cancelled = false;
      binding.evidence = evidence;
      binding.caseOnly = caseOnly;
      binding.onState({status:caseOnly ? 'case_only' : 'pending', paths:[],
        message:caseOnly ? 'This edit is for the current case only. No reusable guidance will be saved.'
          : 'Your edited draft is available. Reviewing the correction for future use.'});
      if (!binding.pending) { binding.pending = true; this.queue.push(binding); }
      void this.drain();
    }
    cancel(binding) {
      binding.cancelled = true;
      binding.revision += 1;
      binding.onState({status:'cancelled',paths:[],
        message:'Future-use review stopped. Your edited draft is unchanged. Completed source writes are not undone.'});
    }
    async waitForDraft() {
      while (this.paused()) await new Promise(resolve => setTimeout(resolve, 100));
    }
    async drain() {
      if (this.running) return;
      this.running = true;
      try {
        while (this.queue.length) {
          await this.waitForDraft();
          const binding = this.queue.shift();
          const revision = binding.revision, after = binding.latest;
          const current = () => revision === binding.revision && !binding.cancelled;
          let completed = false;
          try {
            if (binding.cancelled) continue;
            if (binding.caseOnly) { completed = true; continue; }
            const example = JSON.stringify([...binding.evidence, {direct_draft_edit:true,
              before_draft:binding.baseline, selected_ticket_draft:after}]);
            const preview = await this.request('preview-correction', {route:binding.route,
              text:'Review my completed draft edit for future use. Save only a clearly supported reusable correction in its owning source. Case-specific facts are not instructions. Do not regenerate this draft or perform customer actions.', example});
            if (!current()) continue;
            if (!Array.isArray(preview.edits) || typeof preview.summary !== 'string')
              throw new Error('The source review returned an invalid response. Nothing was verified.');
            let receipt;
            if (preview.classification === 'update' && preview.edits.length && preview.proposal_id) {
              await this.waitForDraft();
              if (!current()) continue;
              receipt = await this.request('apply-correction', {proposal_id:preview.proposal_id});
              if (receipt.status !== 'saved' || receipt.source_verified !== true)
                throw new Error('The source write could not be verified. Check the save before retrying.');
            } else if (preview.classification === 'execution_issue' && !preview.edits.length
                && preview.save_status === 'already_covered' && preview.evidence_verified === true
                && preview.evidence?.length) {
              receipt = {status:'already_covered',evidence_verified:true,evidence:preview.evidence,
                paths:[...new Set(preview.evidence.map(item => item.path))],message:preview.summary};
            } else if (!preview.edits.length && ['case_only','needs_context','conflict','app_issue'].includes(preview.classification)) {
              receipt = {status:preview.classification === 'case_only' ? 'case_only' : 'blocked',
                classification:preview.classification,paths:[],message:preview.summary};
            } else throw new Error('The review did not establish a verified save or existing coverage.');
            // A receipt applies only to the edit reviewed, never a newer revision.
            if (current()) binding.onState(receipt);
            completed = true;
          } catch (error) {
            if (current()) binding.onState({status:'unverified',source_verified:false,paths:[],
              message:'Your edited draft is retained. Future-use save is unconfirmed: ' + error.message});
          } finally {
            if (completed) binding.baseline = after;
            binding.pending = false;
            if (revision !== binding.revision && !binding.cancelled) {
              binding.pending = true; this.queue.push(binding);
            }
          }
        }
      } finally { this.running = false; }
    }
  }
  root.AutomaticCorrections = AutomaticCorrections;
  if (typeof module !== 'undefined') module.exports = AutomaticCorrections;
})(typeof window === 'undefined' ? globalThis : window);
