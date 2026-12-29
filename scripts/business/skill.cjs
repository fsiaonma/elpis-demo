const { bindCapability, loadCapabilityDefinition } = require('@fsiaonma/elpis/core');
const { sample, run } = require('./sample.cjs');

const definition = loadCapabilityDefinition('resume.owner');
const fixtures = new Map([[sample, { id: sample, load: run }]]);

function makeSkill(revision, records) {
  const capability = bindCapability(definition, {
    parse(input) {
      if (typeof input?.target !== 'string') throw new Error();
      return input.target;
    },
    authorize(target, caller) {
      return caller?.allowed === true && caller.subject === 'local-review' && fixtures.has(target);
    },
    execute(target, caller) {
      const item = fixtures.get(target);
      // Keep the actual access record inside this trusted job, outside the model response.
      records.push({ runId: caller.runId, capabilityId: definition.id, revision,
        target: item.id, scope: caller.subject + ':read' });
      return item.load(item.id);
    },
    present(projection) { return projection; }
  });
  return {
    name: definition.skills[0], description: definition.purpose,
    capability: { definition, revision },
    inputSchema: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'] },
    execute(input, ctx) {
      return capability.invoke(input, { ...ctx.context?.caller, runId: ctx.runId });
    }
  };
}
module.exports = { definition, makeSkill };
