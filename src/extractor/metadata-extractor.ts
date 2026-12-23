import { MermaidNode } from '../types/mermaid';
import { FlowFormula } from '../types/flow-dsl';
import { ElementType, ExtractedMetadata } from '../types';

export class MetadataExtractor {
  extract(node: MermaidNode): ExtractedMetadata {
    const type = this.extractType(node.label);
    const apiName = this.extractApiName(node.label, node.id);
    const label = this.extractLabel(node.label);
    const properties = this.extractProperties(node.label, type);
    this.validateApiName(apiName);
    return { type, apiName, label, properties };
  }

  private decodeMermaidText(value: string): string {
    return value
      .replace(/#quot;/g, '"')
      .replace(/#91;/g, '[')
      .replace(/#93;/g, ']')
      .replace(/#123;/g, '{')
      .replace(/#125;/g, '}')
      .replace(/#40;/g, '(')
      .replace(/#41;/g, ')')
      .replace(/&#124;/g, '|');
  }

  private lines(label: string): string[] {
    return label
      .replace(/\\n/g, '\n')
      .split('\n')
      .map((line) => this.decodeMermaidText(line.trim()));
  }

  private extractType(label: string): ElementType {
    const firstLine = this.lines(label)[0].toUpperCase();
    if (firstLine.startsWith('START:')) return 'Start';
    if (firstLine.startsWith('END:')) return 'End';
    if (firstLine.startsWith('ASSIGNMENT:')) return 'Assignment';
    if (firstLine.startsWith('DECISION:')) return 'Decision';
    if (firstLine.startsWith('SCREEN:')) return 'Screen';
    if (firstLine.startsWith('CREATE:')) return 'RecordCreate';
    if (firstLine.startsWith('UPDATE:')) return 'RecordUpdate';
    if (firstLine.startsWith('SUBFLOW:')) return 'Subflow';
    if (firstLine.startsWith('LOOP:')) return 'Loop';
    if (firstLine.startsWith('WAIT:')) return 'Wait';
    if (firstLine.startsWith('GET:')) return 'GetRecords';
    if (firstLine.startsWith('FAULT:')) return 'Fault';
    throw new Error(`Unknown element type in label: ${firstLine}`);
  }

  private extractApiName(label: string, nodeId: string): string {
    const apiMatch = this.lines(label).join('\n').match(/api:\s*(\w+)/i);
    if (apiMatch) return apiMatch[1];
    const displayLabel = this.extractLabel(label);
    const cleaned = displayLabel.replace(/[^a-zA-Z0-9\s]/g, '').replace(/\s+/g, '_');
    return cleaned || nodeId;
  }

  private extractLabel(label: string): string {
    const firstLine = this.lines(label)[0];
    const match = firstLine.match(/^(START|END|ASSIGNMENT|DECISION|SCREEN|FAULT|SUBFLOW|LOOP|WAIT|GET|CREATE|UPDATE):\s*(.+)$/i);
    return match ? match[2].trim() : firstLine;
  }

  private validateApiName(apiName: string): void {
    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(apiName)) throw new Error(`Invalid API name: ${apiName}`);
  }

  private extractProperties(label: string, type: ElementType): Record<string, any> {
    let properties: Record<string, any>;
    switch (type) {
      case 'Start': properties = this.extractStartProperties(label); break;
      case 'Assignment': properties = this.extractAssignmentProperties(label); break;
      case 'Decision': properties = this.extractDecisionProperties(label); break;
      case 'Screen': properties = this.extractScreenProperties(label); break;
      case 'RecordCreate': properties = this.extractRecordCreateProperties(label); break;
      case 'RecordUpdate': properties = this.extractRecordUpdateProperties(label); break;
      case 'Subflow': properties = this.extractSubflowProperties(label); break;
      case 'Loop': properties = this.extractLoopProperties(label); break;
      case 'Wait': properties = this.extractWaitProperties(label); break;
      case 'GetRecords': properties = this.extractGetRecordsProperties(label); break;
      default: properties = {};
    }

    const layout = this.extractLayout(label);
    return layout ? { ...properties, layout } : properties;
  }

  private extractLayout(label: string): { x: number; y: number } | undefined {
    for (const line of this.lines(label)) {
      const match = line.match(/^layout:\s*pos:\s*(-?\d+)\s*,\s*(-?\d+)$/i);
      if (match) return { x: Number(match[1]), y: Number(match[2]) };
    }
    return undefined;
  }

  private extractStartProperties(label: string): Record<string, any> {
    let flowKind: 'Screen' | 'Autolaunched' | 'RecordTriggered' | 'ScheduleTriggered' | 'PlatformEventTriggered' | undefined;
    let flowLabel: string | undefined;
    let apiVersion: string | undefined;
    let status: 'Draft' | 'Active' | 'Obsolete' | undefined;
    let object = '';
    let triggerType: 'RecordBeforeSave' | 'RecordAfterSave' | 'RecordBeforeDelete' | undefined;
    let recordTriggerType: 'Create' | 'Update' | 'CreateAndUpdate' | 'Delete' | undefined;
    let filterLogic: string | undefined;
    let doesRequireRecordChangedToMeetCriteria: boolean | undefined;
    let scheduleFrequency: 'Once' | 'Daily' | 'Weekly' | undefined;
    let scheduleStartDate: string | undefined;
    let scheduleStartTime: string | undefined;
    let platformEventApiName: string | undefined;
    const filters: any[] = [];
    const variables: any[] = [];
    const choices: any[] = [];
    const formulas: FlowFormula[] = [];

    for (const line of this.lines(label).slice(1)) {
      if (/^formula:/i.test(line)) {
        const match = line.match(
          /^formula:\s*([A-Za-z][A-Za-z0-9_]*)\s+([A-Za-z]+|-)\s*(?:scale=(\d+)\s*)?=\s*(.*)$/i,
        );
        if (!match) throw new Error('Invalid formula resource declaration');
        const [, name, dataType, scale, expression] = match;
        formulas.push({
          name,
          ...(dataType !== '-' ? { dataType: dataType as FlowFormula['dataType'] } : {}),
          expression: decodeURIComponent(expression),
          ...(scale !== undefined ? { scale: Number(scale) } : {}),
        });
        continue;
      }
      const explicitLabel = line.match(/^flow-label:\s*(.*)$/i);
      if (explicitLabel) {
        if (flowLabel !== undefined) throw new Error('Duplicate flow label');
        flowLabel = decodeURIComponent(explicitLabel[1]);
        continue;
      }
      const flow = line.match(/^flow:\s*(.+)$/i)?.[1]?.toLowerCase();
      if (flow === 'screen') flowKind = 'Screen';
      if (flow === 'autolaunched' || flow === 'auto-launched') flowKind = 'Autolaunched';
      if (flow === 'record-triggered' || flow === 'recordtriggered') flowKind = 'RecordTriggered';
      if (flow === 'schedule-triggered' || flow === 'scheduletriggered' || flow === 'scheduled') flowKind = 'ScheduleTriggered';
      if (flow === 'platform-event-triggered' || flow === 'platformeventtriggered' || flow === 'platform-event') flowKind = 'PlatformEventTriggered';

      const version = line.match(/^api-version:\s*([\d.]+)/i);
      if (version) apiVersion = version[1];
      const statusMatch = line.match(/^status:\s*(draft|active|obsolete)/i);
      if (statusMatch) status = `${statusMatch[1][0].toUpperCase()}${statusMatch[1].slice(1).toLowerCase()}` as any;
      const objectMatch = line.match(/^object:\s*([A-Za-z0-9_]+)/i);
      if (objectMatch) object = objectMatch[1];
      const eventMatch = line.match(/^event:\s*([A-Za-z][A-Za-z0-9_]*)$/i);
      if (eventMatch) platformEventApiName = eventMatch[1];

      const trigger = line.match(/^trigger:\s*(before-save|after-save|before-delete)/i)?.[1]?.toLowerCase();
      if (trigger === 'before-save') triggerType = 'RecordBeforeSave';
      if (trigger === 'after-save') triggerType = 'RecordAfterSave';
      if (trigger === 'before-delete') triggerType = 'RecordBeforeDelete';

      const recordTrigger = line.match(/^record-trigger:\s*(create-and-update|create|update|delete)/i)?.[1]?.toLowerCase();
      if (recordTrigger === 'create') recordTriggerType = 'Create';
      if (recordTrigger === 'update') recordTriggerType = 'Update';
      if (recordTrigger === 'create-and-update') recordTriggerType = 'CreateAndUpdate';
      if (recordTrigger === 'delete') recordTriggerType = 'Delete';

      const frequency = line.match(/^frequency:\s*(once|daily|weekly)$/i)?.[1]?.toLowerCase();
      if (frequency === 'once') scheduleFrequency = 'Once';
      if (frequency === 'daily') scheduleFrequency = 'Daily';
      if (frequency === 'weekly') scheduleFrequency = 'Weekly';
      const startDate = line.match(/^start-date:\s*(\d{4}-\d{2}-\d{2})$/i);
      if (startDate) scheduleStartDate = startDate[1];
      const startTime = line.match(/^start-time:\s*([^\s]+)$/i);
      if (startTime) scheduleStartTime = startTime[1];

      const logic = line.match(/^filter-logic:\s*(.+)$/i);
      if (logic) filterLogic = logic[1].trim();
      const changed = line.match(/^require-changed-to-meet-criteria:\s*(true|false)$/i);
      if (changed) doesRequireRecordChangedToMeetCriteria = changed[1].toLowerCase() === 'true';
      const filter = line.match(/^filter:\s*([A-Za-z0-9_.]+)\s*=\s*(.+)$/i);
      if (filter) filters.push({ field: filter[1], operator: 'EqualTo', value: filter[2].trim() });

      const variable = line.match(/^variable:\s*([A-Za-z][A-Za-z0-9_]*)\s+([A-Za-z]+)(.*)$/i);
      if (variable) {
        const flags = variable[3].toLowerCase();
        const objectType = variable[3].match(/object=([A-Za-z0-9_]+)/i)?.[1];
        variables.push({
          name: variable[1],
          dataType: variable[2],
          isCollection: /\bcollection\b/.test(flags),
          isInput: /\binput\b/.test(flags),
          isOutput: /\boutput\b/.test(flags),
          ...(objectType ? { objectType } : {}),
        });
      }
      const choice = line.match(/^choice:\s*([A-Za-z][A-Za-z0-9_]*)\s*\(([A-Za-z]+)\)\s*=\s*(.+?)\s*\|\s*(.+)$/i);
      if (choice) {
        choices.push({
          name: choice[1],
          dataType: choice[2],
          value: choice[3].trim(),
          label: choice[4].trim(),
        });
      }
    }

    const trigger = flowKind === 'RecordTriggered' && (object || triggerType || recordTriggerType)
      ? {
          object,
          triggerType,
          recordTriggerType,
          filters,
          filterLogic,
          doesRequireRecordChangedToMeetCriteria,
        }
      : undefined;
    const schedule = flowKind === 'ScheduleTriggered' || scheduleFrequency || scheduleStartDate || scheduleStartTime
      ? {
          frequency: scheduleFrequency,
          startDate: scheduleStartDate,
          startTime: scheduleStartTime,
          object: object || undefined,
          filters,
          filterLogic,
        }
      : undefined;
    const platformEvent = flowKind === 'PlatformEventTriggered' || platformEventApiName
      ? { eventApiName: platformEventApiName || object || '' }
      : undefined;
    return {
      flowKind,
      ...(flowLabel !== undefined ? { flowLabel } : {}),
      apiVersion,
      status,
      trigger,
      schedule,
      platformEvent,
      variables,
      choices,
      ...(formulas.length ? { formulas } : {}),
    };
  }

  private extractAssignmentProperties(label: string): Record<string, any> {
    const assignments: Array<{ variable: string; value: string }> = [];
    for (const line of this.lines(label)) {
      const match = line.match(/set:\s*([A-Za-z0-9_.$]+)\s*=\s*(.+)/i);
      if (match) assignments.push({ variable: match[1], value: match[2].trim() });
    }
    return { assignments };
  }

  private extractDecisionProperties(label: string): Record<string, any> {
    const conditions: string[] = [];
    let conditionLogic: string | undefined;
    const outcomeLabels: { name: string; label: string }[] = [];
    for (const line of this.lines(label)) {
      const outcomeLabel = line.match(/^outcome-label:\s*([^\s=]+)\s*=\s*(.*)$/i);
      if (outcomeLabel) {
        const name = decodeURIComponent(outcomeLabel[1]);
        if (outcomeLabels.some((item) => item.name === name))
          throw new Error(`Duplicate outcome label: ${name}`);
        outcomeLabels.push({ name, label: decodeURIComponent(outcomeLabel[2]) });
        continue;
      }
      const match = line.match(/condition:\s*(.+)/i);
      if (match) conditions.push(match[1].trim());
      const logic = line.match(/^conditionLogic:\s*(.+)$/i);
      if (logic) conditionLogic = logic[1].trim();
    }
    return { conditions, conditionLogic, ...(outcomeLabels.length ? { outcomeLabels } : {}) };
  }

  private extractScreenProperties(label: string): Record<string, any> {
    const components: any[] = [];
    let currentComponent: any = null;
    let allowBack: boolean | undefined;
    let allowFinish: boolean | undefined;
    let allowPause: boolean | undefined;
    let showFooter: boolean | undefined;
    let showHeader: boolean | undefined;

    const flush = () => {
      if (currentComponent) components.push(currentComponent);
      currentComponent = null;
    };

    for (const line of this.lines(label).slice(1)) {
      const nav = line.match(/^(allow-back|allow-finish|allow-pause|show-footer|show-header):\s*(true|false)$/i);
      if (nav) {
        const value = nav[2].toLowerCase() === 'true';
        if (nav[1].toLowerCase() === 'allow-back') allowBack = value;
        if (nav[1].toLowerCase() === 'allow-finish') allowFinish = value;
        if (nav[1].toLowerCase() === 'allow-pause') allowPause = value;
        if (nav[1].toLowerCase() === 'show-footer') showFooter = value;
        if (nav[1].toLowerCase() === 'show-header') showHeader = value;
        continue;
      }

      const input = line.match(/^input:\s*([A-Za-z][A-Za-z0-9_]*)\s*\(([A-Za-z]+)\)\s*\[([A-Za-z]+)\]\s*\|\s*(.+)$/i);
      if (input) {
        flush();
        currentComponent = {
          type: input[3],
          name: input[1],
          dataType: input[2],
          label: input[4].trim(),
        };
        continue;
      }

      // Backward compatibility with the pre-Wave-6 field syntax.
      const fieldMatch = line.match(/^field:\s*(\w+)(?:\s*\((.+)\))?/i);
      if (fieldMatch) {
        flush();
        currentComponent = { type: 'InputField', name: fieldMatch[1], dataType: fieldMatch[2] || 'String', label: fieldMatch[1] };
        continue;
      }

      const displayMatch = line.match(/^display:\s*([^|]+?)\s*\|\s*(.*)$/i);
      if (displayMatch) {
        flush();
        currentComponent = { type: 'DisplayText', name: displayMatch[1].trim(), text: displayMatch[2].trim() };
        continue;
      }
      const legacyDisplay = line.match(/^display:\s*(.+)$/i);
      if (legacyDisplay) {
        flush();
        currentComponent = { type: 'DisplayText', name: `Display_${components.length}`, text: legacyDisplay[1].trim() };
        continue;
      }

      if (currentComponent) {
        const choices = line.match(/^choices:\s*(.+)$/i);
        if (choices) currentComponent.choiceReferences = choices[1].split(',').map((item) => item.trim()).filter(Boolean);
        const target = line.match(/^target:\s*(.+)$/i);
        if (target) currentComponent.target = target[1].trim();
        const defaultValue = line.match(/^default:\s*(.+)$/i);
        if (defaultValue) currentComponent.defaultValue = defaultValue[1].trim();
        const required = line.match(/^required:\s*(true|false)$/i);
        if (required) currentComponent.required = required[1].toLowerCase() === 'true';
        const visibleIf = line.match(/^visible-if:\s*(.+)$/i);
        if (visibleIf) currentComponent.visibilityCondition = visibleIf[1].trim();
      }
    }
    flush();
    return { components, allowBack, allowFinish, allowPause, showFooter, showHeader };
  }

  private extractRecordCreateProperties(label: string): Record<string, any> {
    return this.extractRecordProperties(label, false);
  }

  private extractRecordUpdateProperties(label: string): Record<string, any> {
    return this.extractRecordProperties(label, true);
  }

  private extractRecordProperties(label: string, includeFilters: boolean): Record<string, any> {
    const fields: Record<string, string> = {};
    const filters: any[] = [];
    let object = '';
    let filterLogic: string | undefined;
    for (const line of this.lines(label)) {
      const objectMatch = line.match(/object:\s*(\w+)/i);
      if (objectMatch) { object = objectMatch[1]; continue; }
      const field = line.match(/field:\s*([A-Za-z0-9_.]+)\s*=\s*(.+)/i);
      if (field) { fields[field[1]] = field[2].trim(); continue; }
      if (includeFilters) {
        const logic = line.match(/^filterLogic:\s*(.+)$/i);
        if (logic) { filterLogic = logic[1].trim(); continue; }
        const filter = line.match(/filter:\s*([A-Za-z0-9_.]+)\s*=\s*(.+)/i);
        if (filter) filters.push({ field: filter[1], operator: 'EqualTo', value: filter[2].trim() });
      }
    }
    return includeFilters ? { object, fields, filters, filterLogic } : { object, fields };
  }

  private extractSubflowProperties(label: string): Record<string, any> {
    let flowName = '';
    const inputAssignments: any[] = [];
    const outputAssignments: any[] = [];
    for (const line of this.lines(label)) {
      const flow = line.match(/^flow:\s*([A-Za-z0-9_]+)/i);
      if (flow) { flowName = flow[1]; continue; }
      const input = line.match(/input:\s*(\w+)\s*=\s*(.+)/i);
      if (input) { inputAssignments.push({ name: input[1], value: input[2].trim() }); continue; }
      const output = line.match(/output:\s*(\w+)\s*=\s*(.+)/i);
      if (output) outputAssignments.push({ name: output[1], value: output[2].trim() });
    }
    return { flowName, inputAssignments, outputAssignments };
  }

  private extractLoopProperties(label: string): Record<string, any> {
    for (const line of this.lines(label)) {
      const collection = line.match(/collection:\s*(\w+)/i);
      if (collection) return { collection: collection[1] };
    }
    return {};
  }

  private extractWaitProperties(label: string): Record<string, any> {
    let condition: string | undefined;
    let durationValue: number | undefined;
    let durationUnit: 'Seconds' | 'Minutes' | 'Hours' | 'Days' | undefined;
    let eventName: string | undefined;
    let waitType: 'condition' | 'duration' | 'event' | undefined;
    for (const line of this.lines(label)) {
      const mode = line.match(/mode:\s*(\w+)/i)?.[1]?.toLowerCase();
      if (mode === 'duration' || mode === 'event' || mode === 'condition') waitType = mode as any;
      const cond = line.match(/condition:\s*(.+)/i);
      if (cond) { condition = cond[1].trim(); waitType = waitType || 'condition'; }
      const dur = line.match(/duration:\s*([\d.]+)\s*([smhd]?)/i);
      if (dur) {
        const units: Record<string, any> = { s: 'Seconds', m: 'Minutes', h: 'Hours', d: 'Days' };
        durationValue = parseFloat(dur[1]); durationUnit = units[(dur[2] || 's').toLowerCase()]; waitType = 'duration';
      }
      const evt = line.match(/event:\s*(\w+)/i);
      if (evt) { eventName = evt[1]; waitType = 'event'; }
    }
    return { waitType, condition, durationValue, durationUnit, eventName };
  }

  private extractGetRecordsProperties(label: string): Record<string, any> {
    const fields: string[] = [];
    const filters: any[] = [];
    let object = '';
    let sortField: string | undefined;
    let sortDirection: 'Ascending' | 'Descending' | undefined;
    for (const line of this.lines(label)) {
      const obj = line.match(/object:\s*([A-Za-z0-9_]+)/i);
      if (obj) { object = obj[1]; continue; }
      const field = line.match(/^field:\s*([A-Za-z0-9_.]+)$/i);
      if (field) { fields.push(field[1]); continue; }
      const filter = line.match(/filter:\s*([A-Za-z0-9_.]+)\s*=\s*(.+)/i);
      if (filter) filters.push({ field: filter[1], operator: 'EqualTo', value: filter[2].trim() });
      const sort = line.match(/sort:\s*([A-Za-z0-9_.]+)\s*(asc|desc)?/i);
      if (sort) { sortField = sort[1]; sortDirection = sort[2]?.toLowerCase() === 'desc' ? 'Descending' : 'Ascending'; }
    }
    return { object, fields, filters, sortField, sortDirection };
  }
}
