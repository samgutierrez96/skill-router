// Appended only to a hash-verified staged vendor copy. Existing guards stay intact.
async function debuggerClick(tabId, x, y, bound = false) {
  await debuggerAttach(tabId);
  const lease = await RouterBackgroundFocus.acquire(tabId,{chrome,send:cdpSend});
  let result;
  let originalError;
  try {
    // One call, even on an uncertain outcome: never run a second activation.
    result = await routerDebuggerClickOriginal(tabId,x,y,bound);
  } catch (error) {
    originalError = error;
  }
  const focus = await lease.restore();
  if (originalError) throw originalError; // Preserve the vendor's sent/unknown flags.
  return {...result,router_background_focus:focus,
    ...(!focus.restored?{focus_cleanup_required:true}:{} )};
}
