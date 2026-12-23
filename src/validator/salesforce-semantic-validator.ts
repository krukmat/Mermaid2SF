import {
  FlowDSL,
  FlowElement,
  FlowValueLike,
  normalizeFlowValue,
  parseConditionExpression,
  resolveFlowKind,
} from '../types/flow-dsl';
import { ValidationError, ValidationWarning } from '../types/validation';

export interface SalesforceSemanticResult {
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export class SalesforceSemanticValidator {
  validate(dsl: FlowDSL): SalesforceSemanticResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    this.validateFlowFamily(dsl, errors, warnings);
    this.validateApiNames(dsl, errors);
    this.validateRequiredMetadata(dsl, errors);
    this.validateDecisions(dsl, errors);
    this.validateScreens(dsl, errors);
    this.validateResources(dsl, errors);
    this.warnExperimentalElements(dsl, warnings);
    return { errors, warnings };
  }

  private validateFlowFamily(dsl: FlowDSL, errors: ValidationError[], warnings: ValidationWarning[]): void {
    const kind = resolveFlowKind(dsl);
    const screens = dsl.elements.filter((element) => element.type === 'Screen');
    if (kind !== 'Screen' && screens.length > 0) {
      for (const screen of screens) this.error(errors, 'M2SF-SF-001', 'Screen elements are only valid in Screen Flows.', screen.id);
    }
    if (kind === 'Screen' && screens.length === 0) {
      warnings.push({ code: 'M2SF-SF-002', message: 'Screen Flow contains no Screen element.' });
    }
    if (kind === 'RecordTriggered') {
      if (!dsl.trigger) {
        this.error(errors, 'M2SF-SF-003', 'Record-Triggered Flow requires trigger metadata.');
      } else {
        if (!dsl.trigger.object?.trim()) this.error(errors, 'M2SF-SF-004', 'Record-Triggered Flow requires trigger.object.');
        if (!dsl.trigger.triggerType) this.error(errors, 'M2SF-SF-005', 'Record-Triggered Flow requires trigger.triggerType.');
        if (!dsl.trigger.recordTriggerType) this.error(errors, 'M2SF-SF-006', 'Record-Triggered Flow requires trigger.recordTriggerType.');
        if (dsl.trigger.triggerType === 'RecordBeforeDelete' && dsl.trigger.recordTriggerType !== 'Delete') {
          this.error(errors, 'M2SF-SF-017', 'RecordBeforeDelete requires recordTriggerType Delete.');
        }
        if (dsl.trigger.recordTriggerType === 'Delete' && dsl.trigger.triggerType !== 'RecordBeforeDelete') {
          this.error(errors, 'M2SF-SF-018', 'recordTriggerType Delete requires triggerType RecordBeforeDelete.');
        }
        if (dsl.trigger.triggerType === 'RecordBeforeSave') {
          const allowedBeforeSave = new Set(['Start', 'End', 'Assignment', 'Decision', 'GetRecords', 'Loop']);
          for (const element of dsl.elements) {
            if (!allowedBeforeSave.has(element.type)) {
              this.error(
                errors,
                'M2SF-SF-008',
                `RecordBeforeSave supports only Assignment, Decision, GetRecords, and Loop; ${element.type} is not allowed.`,
                element.id,
              );
            }
          }
        }
      }
      if (dsl.schedule) warnings.push({ code: 'M2SF-SF-016', message: 'Schedule metadata is ignored for RecordTriggered Flow.' });
    } else if (kind === 'ScheduleTriggered') {
      if (!dsl.schedule) {
        this.error(errors, 'M2SF-SF-009', 'Schedule-Triggered Flow requires schedule metadata.');
      } else {
        if (!['Once', 'Daily', 'Weekly'].includes(dsl.schedule.frequency)) {
          this.error(errors, 'M2SF-SF-012', 'Schedule-Triggered Flow frequency must be Once, Daily, or Weekly.');
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dsl.schedule.startDate || '')) {
          this.error(errors, 'M2SF-SF-013', 'Schedule-Triggered Flow requires startDate in YYYY-MM-DD format.');
        }
        if (!/^\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(dsl.schedule.startTime || '')) {
          this.error(errors, 'M2SF-SF-014', 'Schedule-Triggered Flow requires startTime such as 02:00:00.000Z.');
        }
        if ((dsl.schedule.filters || []).length > 0 && !dsl.schedule.object?.trim()) {
          this.error(errors, 'M2SF-SF-015', 'Schedule-Triggered Flow entry filters require schedule.object.');
        }
      }
      if (dsl.trigger) warnings.push({ code: 'M2SF-SF-007', message: 'Record trigger metadata is ignored for ScheduleTriggered Flow.' });
      if (dsl.platformEvent) warnings.push({ code: 'M2SF-SF-024', message: 'Platform event metadata is ignored for ScheduleTriggered Flow.' });
    } else if (kind === 'PlatformEventTriggered') {
      if (!dsl.platformEvent) {
        this.error(errors, 'M2SF-SF-019', 'Platform Event-Triggered Flow requires platformEvent metadata.');
      } else if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(dsl.platformEvent.eventApiName || '')) {
        this.error(errors, 'M2SF-SF-023', 'Platform Event API name must be a valid Salesforce API name.');
      }
      if (dsl.trigger || dsl.schedule) {
        this.error(errors, 'M2SF-SF-025', 'Platform Event-Triggered Flow cannot mix record-trigger or schedule metadata.');
      }
    } else {
      if (dsl.trigger) warnings.push({ code: 'M2SF-SF-007', message: `Trigger metadata is ignored for ${kind} Flow.` });
      if (dsl.schedule) warnings.push({ code: 'M2SF-SF-016', message: `Schedule metadata is ignored for ${kind} Flow.` });
      if (dsl.platformEvent) warnings.push({ code: 'M2SF-SF-024', message: `Platform event metadata is ignored for ${kind} Flow.` });
    }
  }

  private validateApiNames(dsl: FlowDSL, errors: ValidationError[]): void {
    const seen = new Map<string, string>();
    for (const element of dsl.elements) {
      if (element.type === 'Start' || element.type === 'End') continue;
      const name = element.apiName || element.id;
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) this.error(errors, 'M2SF-SF-010', `Invalid Salesforce API name "${name}".`, element.id);
      const previous = seen.get(name);
      if (previous) this.error(errors, 'M2SF-SF-011', `Duplicate Salesforce API name "${name}" (also used by ${previous}).`, element.id);
      else seen.set(name, element.id);
    }
  }

  private validateRequiredMetadata(dsl: FlowDSL, errors: ValidationError[]): void {
    for (const element of dsl.elements) {
      switch (element.type) {
        case 'RecordCreate':
        case 'RecordUpdate':
        case 'GetRecords':
          if (!element.object?.trim()) this.error(errors, 'M2SF-SF-020', `${element.type} requires a Salesforce object API name.`, element.id);
          break;
        case 'Subflow':
          if (!element.flowName?.trim()) this.error(errors, 'M2SF-SF-021', 'Subflow requires an explicit child Flow API name (flow: Child_Flow).', element.id);
          break;
        case 'Loop':
          if (!element.collection?.trim()) this.error(errors, 'M2SF-SF-022', 'Loop requires a collection reference.', element.id);
          break;
      }
    }
  }

  private validateScreens(dsl: FlowDSL, errors: ValidationError[]): void {
    const choices = new Set((dsl.choices || []).map((choice) => choice.name));
    for (const element of dsl.elements) {
      if (element.type !== 'Screen') continue;

      if (element.allowBack === false && element.allowFinish === false) {
        this.error(errors, 'M2SF-SF-026', 'A Screen cannot disable both Previous and Finish navigation.', element.id);
      }

      const seen = new Set<string>();
      for (const component of element.components) {
        if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(component.name)) {
          this.error(errors, 'M2SF-SF-027', `Invalid Screen component API name "${component.name}".`, element.id);
        } else if (seen.has(component.name)) {
          this.error(errors, 'M2SF-SF-027', `Duplicate Screen component API name "${component.name}".`, element.id);
        }
        seen.add(component.name);

        const type = component.type === 'Field' ? 'InputField' : component.type;
        const guaranteedTypes = new Set(['InputField', 'LargeTextArea', 'DisplayText', 'RadioButtons', 'DropdownBox']);
        if (!guaranteedTypes.has(type)) {
          this.error(errors, 'M2SF-SF-032', `Screen component type ${component.type} is outside the Wave 6 guaranteed subset.`, element.id);
        }

        if (type === 'InputField' && !component.dataType?.trim()) {
          this.error(errors, 'M2SF-SF-029', `Screen input ${component.name} requires dataType.`, element.id);
        }
        if ((type === 'InputField' || type === 'LargeTextArea' || type === 'RadioButtons' || type === 'DropdownBox') && !(component.label || component.text)?.trim()) {
          this.error(errors, 'M2SF-SF-029', `Screen input ${component.name} requires a field label.`, element.id);
        }
        if (type === 'DisplayText' && !component.text?.trim()) {
          this.error(errors, 'M2SF-SF-033', `DisplayText ${component.name} requires text.`, element.id);
        }

        if (type === 'RadioButtons' || type === 'DropdownBox') {
          if (!component.choiceReferences?.length) {
            this.error(errors, 'M2SF-SF-028', `${type} ${component.name} requires at least one choice reference.`, element.id);
          }
        }
        for (const choice of component.choiceReferences || []) {
          if (!choices.has(choice)) {
            this.error(errors, 'M2SF-SF-028', `Screen component ${component.name} references unknown choice "${choice}".`, element.id);
          }
        }

        if ((component.visibility?.conditions?.length || 0) > 1) {
          this.error(errors, 'M2SF-SF-034', `Screen component ${component.name} has multiple visibility conditions; Wave 6 guarantees one.`, element.id);
        }
      }
    }
  }

  private validateDecisions(dsl: FlowDSL, errors: ValidationError[]): void {
    for (const element of dsl.elements) {
      if (element.type !== 'Decision') continue;
      for (const outcome of element.outcomes) {
        if (outcome.isDefault) continue;
        const structured = outcome.conditions || [];
        const legacy = outcome.condition ? parseConditionExpression(outcome.condition) : undefined;
        if (structured.length === 0 && !legacy) {
          this.error(
            errors,
            'M2SF-SF-030',
            `Decision outcome "${outcome.name}" needs a real condition. Use "Outcome if $Record.Field = value" or structured FlowIR conditions.`,
            element.id,
          );
        }
      }
    }
  }

  private validateResources(dsl: FlowDSL, errors: ValidationError[]): void {
    const resources = new Set((dsl.variables || []).map((variable) => variable.name));
    for (const choice of dsl.choices || []) resources.add(choice.name);
    const elements = new Set<string>();
    for (const element of dsl.elements) {
      elements.add(element.id);
      elements.add(element.apiName || element.id);
      if (element.type === 'Screen') {
        for (const component of element.components) resources.add(component.name);
      }
    }

    for (const formula of dsl.formulas || []) {
      if (resources.has(formula.name) || elements.has(formula.name)) {
        this.error(errors, 'M2SF-SF-042', `Duplicate formula resource name "${formula.name}".`);
      }
      const dataType = formula.dataType ?? 'Number';
      if (formula.scale !== undefined && dataType !== 'Number' && dataType !== 'Currency') {
        this.error(
          errors,
          'M2SF-SF-043',
          'Formula scale is limited to Number or Currency resources.',
        );
      }
      resources.add(formula.name);
    }

    const check = (value: FlowValueLike, element: FlowElement) => {
      const normalized = normalizeFlowValue(value);
      if (normalized.kind !== 'reference') return;
      const name = normalized.name;
      if (name.startsWith('$')) {
        if (name === '$Record' || name.startsWith('$Record.')) {
          const kind = resolveFlowKind(dsl);
          const hasRecordContext = kind === 'RecordTriggered' || (kind === 'ScheduleTriggered' && Boolean(dsl.schedule?.object)) || kind === 'PlatformEventTriggered';
          if (!hasRecordContext) {
            this.error(errors, 'M2SF-SF-041', '$Record requires Record-Triggered Flow, a Schedule-Triggered Flow with object context, or Platform Event-Triggered Flow.', element.id);
          }
        }
        return;
      }
      const root = name.split('.')[0];
      if (!resources.has(root) && !elements.has(root)) {
        this.error(errors, 'M2SF-SF-040', `Reference "${name}" does not resolve to a declared resource or Flow element.`, element.id);
      }
    };

    for (const element of dsl.elements) {
      if (element.type === 'Assignment') for (const item of element.assignments) check(item.value, element);
      if (element.type === 'RecordCreate' || element.type === 'RecordUpdate') for (const value of Object.values(element.fields)) check(value, element);
      if (element.type === 'RecordUpdate' || element.type === 'GetRecords') for (const filter of element.filters || []) check(filter.value, element);
      if (element.type === 'Subflow') for (const input of element.inputAssignments || []) check(input.value, element);
      if (element.type === 'Decision') {
        for (const outcome of element.outcomes) {
          for (const condition of outcome.conditions || []) {
            check(condition.left, element);
            check(condition.right, element);
          }
        }
      }
      if (element.type === 'Screen') {
        for (const component of element.components) {
          if (component.defaultValue !== undefined) check(component.defaultValue, element);
          for (const condition of component.visibility?.conditions || []) {
            check(condition.left, element);
            check(condition.right, element);
          }
        }
      }
    }
  }

  private warnExperimentalElements(dsl: FlowDSL, warnings: ValidationWarning[]): void {
    for (const element of dsl.elements) {
      if (element.type === 'Loop' || element.type === 'Wait' || element.type === 'Fault') {
        warnings.push({
          code: 'M2SF-SF-090',
          message: `${element.type} is experimental and outside the M1-M3 Salesforce correctness contract.`,
          elementId: element.id,
        });
      }
    }
  }

  private error(errors: ValidationError[], code: string, message: string, elementId?: string): void {
    errors.push({ code, message, ...(elementId ? { elementId } : {}) });
  }
}
