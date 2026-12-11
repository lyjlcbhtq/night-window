import {SITES,planDay} from '../astro.mjs';

const station = {type:'string',enum:SITES.map(site=>site.id)};
const inputSchema = {
  type:'object',additionalProperties:false,required:['date','siteA','siteB','threshold'],
  properties:{date:{type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'},siteA:station,siteB:station,threshold:{type:'number',enum:[-6,-12,-18]}},
};

// nsDeploy's public registered action interface. All calculations are local and read-only.
export function registerActions(registry, calculate=planDay) {
  const read = ({date,siteA,siteB,threshold}) => calculate(date,siteA,siteB,threshold);
  registry.register({name:'calculate_darkness',description:'Read the two public stations’ solar darkness intervals in a UTC day.',
    effect:'read',inputSchema,execute(args) {
      const {date,darkA,darkB}=read(args);
      return {date,darkA,darkB};
    }});
  registry.register({name:'read_overlap',description:'Read shared intervals on that UTC day, in milliseconds since the Unix epoch and minutes of duration.',
    effect:'read',inputSchema,execute(args) {
      const {date,shared,totalMinutes,longest}=read(args);
      return {date,shared,totalMinutes,longest};
    }});
}
