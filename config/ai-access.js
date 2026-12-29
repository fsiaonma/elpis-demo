'use strict';

// The login guard sets userId. This single-tenant demo exposes the same project
// summary fields as /api/project/list. Resume workflows use their own controllers.
module.exports = function access(req) {
  const id = req.userId;
  if (typeof id !== 'string' || !id.trim()) return null;
  return {
    scope: JSON.stringify(['elpis-demo', id, 'project-summary-v1']),
    authorize(action) {
      // Elpis checks the stored owner against this scope before returning a trace.
      if (action.type === 'trace') return true;
      if (action.agent !== 'project-assistant') return false;
      return action.type === 'agent' || action.type === 'run' ||
        (action.type === 'skill' && action.name === 'project-query');
    },
    present(answer, agent) {
      if (agent !== 'project-assistant' || typeof answer !== 'string') throw new Error('Access denied');
      return answer;
    },
  };
};
