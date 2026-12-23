import { z } from 'zod';

const ulidStringSchema = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
export const ulidSchema = ulidStringSchema.brand<'Ulid'>();
export const isoDateSchema = z.iso.date().brand<'IsoDate'>();
export const monthDaySchema = z
  .string()
  .regex(/^\d{2}-\d{2}$/)
  .refine((value) => {
    const [monthText, dayText] = value.split('-');
    const month = Number(monthText);
    const day = Number(dayText);
    const date = new Date(Date.UTC(2000, month - 1, day));
    return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  })
  .brand<'MonthDay'>();
export const timestampSchema = z.iso.datetime({ offset: false });

export type Ulid = z.infer<typeof ulidSchema>;
export type IsoDate = z.infer<typeof isoDateSchema>;
export type MonthDay = z.infer<typeof monthDaySchema>;
export type Brand<Value, Name extends string> = Value & { readonly __brand: Name };

export const roleSchema = z.enum(['owner', 'member']);
export const areaKindSchema = z.enum(['bed', 'pot', 'path', 'structure', 'tree']);
export const bedTypeSchema = z.enum(['raised', 'ground']);
export const areaShapeKindSchema = z.enum(['rect', 'circle', 'polygon']);
export const sunSchema = z.enum(['full', 'part_sun', 'part_shade', 'shade', 'unknown']);
export const plantKindSchema = z.enum(['species', 'variety']);
export const plantCategorySchema = z.enum([
  'warm_season',
  'cool_season',
  'herb',
  'flower',
  'perennial',
  'unknown',
]);
export const lifeCycleSchema = z.enum(['annual', 'biennial', 'perennial', 'unknown']);
export const waterNeedsSchema = z.enum(['low', 'moderate', 'high']);
export const qualitySchema = z.enum(['verified', 'source', 'derived', 'missing']);
export const plantRelationKindSchema = z.enum(['companion', 'antagonist']);
export const plantingMethodSchema = z.enum(['direct', 'transplant', 'perennial_set']);
export const regionPatternSchema = z.enum(['grid', 'staggered']);
export const plantingStatusSchema = z.enum([
  'planned',
  'started',
  'growing',
  'harvesting',
  'done',
  'removed',
]);
export const taskTypeSchema = z.enum([
  'seed_start',
  'harden_off',
  'plant',
  'water',
  'fertilize',
  'prune',
  'harvest',
  'clear',
  'inspect',
  'bed_prep',
  'frost_protect',
  'other',
]);
export const taskSourceSchema = z.enum(['generated', 'manual', 'recurring', 'weather']);
export const syncTableSchema = z.enum([
  'households',
  'users',
  'gardens',
  'areas',
  'plant_overrides',
  'plantings',
  'tasks',
  'journal_entries',
  'photos',
]);
export const syncOpKindSchema = z.enum(['put', 'patch', 'delete']);

export type Role = z.infer<typeof roleSchema>;
export type AreaKind = z.infer<typeof areaKindSchema>;
export type AreaShapeKind = z.infer<typeof areaShapeKindSchema>;
export type Sun = z.infer<typeof sunSchema>;
export type PlantKind = z.infer<typeof plantKindSchema>;
export type PlantCategory = z.infer<typeof plantCategorySchema>;
export type LifeCycle = z.infer<typeof lifeCycleSchema>;
export type WaterNeeds = z.infer<typeof waterNeedsSchema>;
export type Quality = z.infer<typeof qualitySchema>;
export type PlantRelationKind = z.infer<typeof plantRelationKindSchema>;
export type PlantingMethod = z.infer<typeof plantingMethodSchema>;
export type RegionPattern = z.infer<typeof regionPatternSchema>;
export type PlantingStatus = z.infer<typeof plantingStatusSchema>;
export type TaskType = z.infer<typeof taskTypeSchema>;
export type TaskSource = z.infer<typeof taskSourceSchema>;
export type SyncedTable = z.infer<typeof syncTableSchema>;
export type SyncOpKind = z.infer<typeof syncOpKindSchema>;

const nullableString = z.string().nullable();
const nullableNumber = z.number().finite().nullable();
const pointSchema = z.object({ x: z.number().finite(), y: z.number().finite() });
const syncedBaseSchema = z.object({
  id: ulidSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export const serverSyncedBaseSchema = syncedBaseSchema.extend({
  clocks: z.record(z.string(), z.string()),
});
const monthWindowSchema = z.object({ start: z.string().nullable(), end: z.string().nullable() });

export const householdSchema = syncedBaseSchema.extend({
  name: z.string().min(1),
  inviteCode: z.string().min(1),
});

export const userSchema = syncedBaseSchema.extend({
  householdId: ulidSchema,
  email: z.email(),
  displayName: z.string().min(1),
  passwordHash: z.string().min(1),
  role: roleSchema,
  calendarToken: z.string().min(1),
});

export const gardenSchema = syncedBaseSchema.extend({
  householdId: ulidSchema,
  name: z.string().min(1),
  latitude: z.number().finite().min(-90).max(90).nullable(),
  longitude: z.number().finite().min(-180).max(180).nullable(),
  timezone: z.string().min(1),
  hardinessZone: nullableString,
  lastSpringFrost: monthDaySchema.nullable(),
  firstFallFrost: monthDaySchema.nullable(),
  frostAlertThresholdC: z.number().finite(),
});

const blockAssignmentSchema = z.object({
  planId: z.string().min(1),
  shift: z.number().int(),
  plantingIds: z.array(ulidStringSchema).length(3),
});

export const gardenBlocksSchema = z
  .object({
    widths: z.array(z.number().positive()).min(1).max(4),
    seasons: z.record(z.string().regex(/^\d{4}$/), z.array(blockAssignmentSchema.nullable())),
  })
  .superRefine(({ widths, seasons }, context) => {
    const plantingIds = new Set<string>();
    for (const [year, assignments] of Object.entries(seasons)) {
      if (assignments.length !== widths.length) {
        context.addIssue({
          code: 'custom',
          path: ['seasons', year],
          message: 'Each season needs an assignment slot for every block.',
        });
      }
      for (const [blockIndex, assignment] of assignments.entries()) {
        if (!assignment) continue;
        for (const [plantingIndex, id] of assignment.plantingIds.entries()) {
          if (plantingIds.has(id)) {
            context.addIssue({
              code: 'custom',
              path: ['seasons', year, blockIndex, 'plantingIds', plantingIndex],
              message: 'Each planting can belong to only one block assignment in an area.',
            });
          }
          plantingIds.add(id);
        }
      }
    }
  });

export type BlockAssignment = z.infer<typeof blockAssignmentSchema>;
export type GardenBlocks = z.infer<typeof gardenBlocksSchema>;

export const areaSchema = syncedBaseSchema
  .extend({
    gardenId: ulidSchema,
    kind: areaKindSchema,
    bedType: bedTypeSchema.nullish(),
    name: z.string().min(1),
    shape: areaShapeKindSchema,
    widthCm: nullableNumber,
    heightCm: nullableNumber,
    diameterCm: nullableNumber,
    pointsCm: z.array(pointSchema).nullable(),
    xCm: z.number().finite(),
    yCm: z.number().finite(),
    rotationDeg: z.number().finite(),
    sun: sunSchema,
    notes: nullableString,
    blocks: gardenBlocksSchema.nullish(),
  })
  .superRefine((area, context) => {
    if (
      area.shape === 'rect' &&
      (area.widthCm === null || area.heightCm === null || area.widthCm <= 0 || area.heightCm <= 0)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['widthCm'],
        message: 'Rectangle dimensions must be positive.',
      });
    }
    if (area.shape === 'circle' && area.diameterCm === null) {
      context.addIssue({
        code: 'custom',
        path: ['diameterCm'],
        message: 'Circles need a diameter.',
      });
    }
    if (area.shape === 'circle' && area.diameterCm !== null && area.diameterCm <= 0) {
      context.addIssue({
        code: 'custom',
        path: ['diameterCm'],
        message: 'Circle diameter must be positive.',
      });
    }
    if (area.shape === 'polygon' && (area.pointsCm === null || area.pointsCm.length < 3)) {
      context.addIssue({
        code: 'custom',
        path: ['pointsCm'],
        message: 'Polygons need at least three points.',
      });
    }
  });

export const plantQualityMapSchema = z.record(z.string(), qualitySchema);
export const zoneCalendarSchema = z.object({
  indoorSow: monthWindowSchema.nullable(),
  transplant: monthWindowSchema.nullable(),
  directSow: monthWindowSchema.nullable(),
  harvest: monthWindowSchema.nullable(),
});

function orderedRange(value: z.ZodNumber) {
  return z
    .object({ min: value, max: value })
    .refine(({ min, max }) => min <= max, 'Inverted range');
}
export const germinationDaysSchema = orderedRange(z.number().int().positive().max(365));
export const seedFields = z.object({
  daysToGermination: germinationDaysSchema,
  plantingDepthCm: orderedRange(z.number().nonnegative().max(30)),
  germinationTemperatureC: orderedRange(z.number().min(-10).max(60)),
  seedingMethod: z.enum(['direct', 'transplant', 'either']),
  growthHabit: z.enum(['Bush', 'Pole', 'Vining', 'Indeterminate', 'Determinate']),
  heatTolerant: z.boolean(),
  coldTolerant: z.boolean(),
});
export const plantSchema = z.object({
  ...seedFields.partial().shape,
  slug: z.string().min(1),
  kind: plantKindSchema,
  parentId: z.string().min(1).nullable(),
  commonName: z.string().min(1),
  botanicalName: nullableString,
  family: nullableString,
  category: plantCategorySchema,
  lifeCycle: lifeCycleSchema,
  plantHeightCm: nullableNumber,
  spacingCm: nullableNumber,
  rowSpacingCm: nullableNumber,
  containerFriendly: z.boolean().nullable(),
  daysToMaturity: z.number().finite().nonnegative().nullable(),
  sun: sunSchema,
  sunNotes: nullableString,
  waterNeeds: waterNeedsSchema.nullable(),
  waterNotes: nullableString,
  soilType: nullableString,
  soilPh: nullableString,
  frostTolerant: z.boolean().nullable(),
  sowIndoorWeeksBeforeFrost: z.number().finite().nullable(),
  sowDirectDaysRelativeLastFrost: z.number().finite().nullable(),
  transplantDaysAfterLastFrost: z.number().finite().nullable(),
  usdaZoneMin: nullableString,
  usdaZoneMax: nullableString,
  zoneCalendars: z.record(z.string(), zoneCalendarSchema),
  sources: z.array(z.string()),
  fieldSources: z.record(z.string(), z.array(z.string().url())),
  license: z.string().min(1),
  quality: plantQualityMapSchema,
});

export const plantRelationSchema = z
  .object({
    plantId: z.string().min(1),
    otherPlantId: z.string().min(1).nullable(),
    otherTerm: nullableString,
    relation: plantRelationKindSchema,
    reason: nullableString,
    source: z.string().min(1),
  })
  .refine((relation) => (relation.otherPlantId === null) !== (relation.otherTerm === null), {
    path: ['otherPlantId'],
    message: 'Provide exactly one of otherPlantId or otherTerm.',
  });

const positive = z.number().positive();
const nonblank = z.string().trim().min(1);
const hardinessZone = z.string().regex(/^(?:[1-9]|1[0-3])[ab]?$/);
export const careFields = z.object({
  family: nonblank,
  lifeCycle: lifeCycleSchema.exclude(['unknown']),
  plantHeightCm: positive,
  spacingCm: positive,
  rowSpacingCm: positive,
  containerFriendly: z.boolean(),
  daysToMaturity: positive,
  sun: sunSchema.exclude(['unknown']),
  sunNotes: nonblank,
  waterNeeds: waterNeedsSchema,
  waterNotes: nonblank,
  soilType: nonblank,
  soilPh: nonblank,
  frostTolerant: z.boolean(),
  sowIndoorWeeksBeforeFrost: z.number().nonnegative(),
  sowDirectDaysRelativeLastFrost: z.number(),
  transplantDaysAfterLastFrost: z.number(),
  usdaZoneMin: hardinessZone,
  usdaZoneMax: hardinessZone,
});
export type CareField = keyof typeof careFields.shape;
export const careFieldNames = careFields.keyof().options;
export function validCareValue(field: string, value: unknown) {
  const key = careFields.keyof().safeParse(field);
  return key.success && careFields.shape[key.data].safeParse(value).success;
}

export const plantOverrideSchema = syncedBaseSchema
  .extend({
    householdId: ulidSchema,
    plantId: z.string().min(1),
    field: z.string().min(1),
    value: z.json(),
  })
  .refine((row) => row.deletedAt !== null || validCareValue(row.field, row.value), {
    message: 'Invalid care field or value',
    path: ['value'],
  });

const growingStepKeySchema = z
  .string()
  .regex(
    /^(?:seed_start|check_germination|bed_prep|harden_off|plant|support|care|harvest|clear|inspect|custom\d+)$/,
  );

export const growingSettingsSchema = z.object({
  mode: z.enum(['seed', 'buy', 'direct', 'perennial']),
  dates: z.record(growingStepKeySchema, z.iso.date()),
  skipped: z.array(growingStepKeySchema),
  extra: z.array(
    z.object({
      title: z.string().refine((title) => title.trim().length > 0, 'Enter a task title.'),
      date: z.iso.date(),
    }),
  ),
  seedLead: z.number().int().nonnegative().nullable(),
  germinationDays: germinationDaysSchema.optional(),
});
export type GrowingSettings = z.infer<typeof growingSettingsSchema>;

export const plantingSchema = syncedBaseSchema
  .extend({
    areaId: ulidSchema,
    plantId: z.string().min(1),
    label: nullableString,
    method: plantingMethodSchema,
    xCm: nullableNumber,
    yCm: nullableNumber,
    regionPointsCm: z.array(pointSchema).nullable(),
    regionPattern: regionPatternSchema.nullable(),
    quantity: z.number().int().positive(),
    spacingCmOverride: z.number().finite().positive().nullable(),
    sowIndoorDate: isoDateSchema.nullable(),
    sowDate: isoDateSchema.nullable(),
    transplantDate: isoDateSchema.nullable(),
    harvestStart: isoDateSchema.nullable(),
    harvestEnd: isoDateSchema.nullable(),
    removeDate: isoDateSchema.nullable(),
    status: plantingStatusSchema,
    successionGroupId: ulidSchema.nullable(),
    notes: nullableString,
    growing: growingSettingsSchema.nullish(),
  })
  .superRefine((planting, context) => {
    const hasPoint = planting.xCm !== null && planting.yCm !== null;
    const hasPartialPoint = (planting.xCm === null) !== (planting.yCm === null);
    const regionPointsCm = planting.regionPointsCm;
    const hasRegion = regionPointsCm !== null;
    if (hasPartialPoint || hasPoint === hasRegion) {
      context.addIssue({
        code: 'custom',
        path: ['xCm'],
        message: 'Provide either both point coordinates or a region, but not both.',
      });
    }
    if (regionPointsCm !== null && regionPointsCm.length < 3) {
      context.addIssue({
        code: 'custom',
        path: ['regionPointsCm'],
        message: 'Regions need at least three points.',
      });
    }
    if (
      (hasRegion && planting.regionPattern === null) ||
      (!hasRegion && planting.regionPattern !== null)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['regionPattern'],
        message: 'A region pattern is required only for region plantings.',
      });
    }
  });

export const taskSchema = syncedBaseSchema.extend({
  gardenId: ulidSchema,
  plantingId: ulidSchema.nullable(),
  areaId: ulidSchema.nullable(),
  type: taskTypeSchema,
  title: z.string().min(1),
  notes: nullableString,
  dueDate: isoDateSchema,
  completedAt: timestampSchema.nullable(),
  completedByUserId: ulidSchema.nullable(),
  snoozedUntil: timestampSchema.nullable(),
  source: taskSourceSchema,
  ruleKey: nullableString,
  userEdited: z.boolean(),
  recurrence: nullableString,
  assigneeUserId: ulidSchema.nullable(),
});

export const journalEntrySchema = syncedBaseSchema.extend({
  gardenId: ulidSchema,
  areaId: ulidSchema.nullable(),
  plantingId: ulidSchema.nullable(),
  date: isoDateSchema,
  text: z.string(),
  harvestWeightG: z.number().finite().nonnegative().nullable(),
  harvestTaskId: ulidSchema.nullable().optional(),
  conflictingWeightsG: z.array(z.number().finite().nonnegative()).nullable().optional(),
  photoIds: z.array(ulidSchema),
});

export const photoSchema = syncedBaseSchema.extend({
  householdId: ulidSchema,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  bytes: z.number().int().nonnegative(),
  path: nullableString,
});

export const opSchema = z.object({
  id: ulidSchema,
  deviceId: z.string().min(1),
  hlc: z.string().regex(/^\d+:\d+:.+$/),
  table: syncTableSchema,
  rowId: ulidSchema,
  kind: syncOpKindSchema,
  patch: z.record(z.string(), z.unknown()),
});
export const opLogEntrySchema = opSchema.extend({ seq: z.number().int().positive() });
export const opsTableSchema = opLogEntrySchema;

export type Household = z.infer<typeof householdSchema>;
export type User = z.infer<typeof userSchema>;
export type Garden = z.infer<typeof gardenSchema>;
export type Area = z.infer<typeof areaSchema>;
export type Plant = z.infer<typeof plantSchema>;
export type PlantRelation = z.infer<typeof plantRelationSchema>;
export type PlantOverride = z.infer<typeof plantOverrideSchema>;
export type Planting = z.infer<typeof plantingSchema>;
export type Task = z.infer<typeof taskSchema>;
export type JournalEntry = z.infer<typeof journalEntrySchema>;
export type Photo = z.infer<typeof photoSchema>;
export type Op = z.infer<typeof opSchema>;
export type OpLogEntry = z.infer<typeof opLogEntrySchema>;

export const syncedTableSchemas = {
  households: householdSchema,
  users: userSchema,
  gardens: gardenSchema,
  areas: areaSchema,
  plant_overrides: plantOverrideSchema,
  plantings: plantingSchema,
  tasks: taskSchema,
  journal_entries: journalEntrySchema,
  photos: photoSchema,
} as const;

export const serverSyncedTableSchemas = {
  households: householdSchema.extend({ clocks: serverSyncedBaseSchema.shape.clocks }),
  users: userSchema.extend({ clocks: serverSyncedBaseSchema.shape.clocks }),
  gardens: gardenSchema.extend({ clocks: serverSyncedBaseSchema.shape.clocks }),
  areas: areaSchema.extend({ clocks: serverSyncedBaseSchema.shape.clocks }),
  plant_overrides: plantOverrideSchema.safeExtend({ clocks: serverSyncedBaseSchema.shape.clocks }),
  plantings: plantingSchema.extend({ clocks: serverSyncedBaseSchema.shape.clocks }),
  tasks: taskSchema.extend({ clocks: serverSyncedBaseSchema.shape.clocks }),
  journal_entries: journalEntrySchema.extend({ clocks: serverSyncedBaseSchema.shape.clocks }),
  photos: photoSchema.extend({ clocks: serverSyncedBaseSchema.shape.clocks }),
} as const;
