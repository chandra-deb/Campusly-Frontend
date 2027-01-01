import type { ActionSchemaCatalogResponse } from '../../models/chat.models';

/**
 * Deterministic mock parity for `GET /api/messaging/assistant/action-schema`.
 * Generated from `CAMS/app/services/action_schema_catalog.py` (`schema_version: "2027-01-01.1"`).
 */
export const MOCK_ACTION_SCHEMA_CATALOG: ActionSchemaCatalogResponse = {
  "schema_version": "2027-01-01.1",
  "actions": {
    "activate_attendance_window": {
      "type": "activate_attendance_window",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "activate_attendance_window",
            "title": "Type",
            "type": "string"
          },
          "activity_id": {
            "minimum": 1,
            "title": "Activity Id",
            "type": "integer"
          },
          "window_id": {
            "minimum": 1,
            "title": "Window Id",
            "type": "integer"
          }
        },
        "required": [
          "type",
          "activity_id",
          "window_id"
        ],
        "title": "ActivateAttendanceWindowAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "attendance",
        "title": "Activate attendance window",
        "tabs": [
          {
            "id": "window",
            "label": "Check-in window"
          }
        ],
        "fields": [
          {
            "path": "window_id",
            "label": "Window",
            "tab": "window",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "attendance.manage"
            ],
            "help_text": null
          }
        ]
      }
    },
    "add_group_knowledge": {
      "type": "add_group_knowledge",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "add_group_knowledge",
            "title": "Type",
            "type": "string"
          },
          "group_ids": {
            "items": {
              "type": "string"
            },
            "maxItems": 10,
            "minItems": 1,
            "title": "Group Ids",
            "type": "array"
          },
          "topic": {
            "maxLength": 120,
            "minLength": 1,
            "title": "Topic",
            "type": "string"
          },
          "statement": {
            "maxLength": 1000,
            "minLength": 1,
            "title": "Statement",
            "type": "string"
          },
          "status": {
            "default": "answer",
            "enum": [
              "answer",
              "pending"
            ],
            "title": "Status",
            "type": "string"
          },
          "activity_id": {
            "anyOf": [
              {
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Activity Id"
          }
        },
        "required": [
          "type",
          "group_ids",
          "topic",
          "statement"
        ],
        "title": "AddGroupKnowledgeAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "group-ops",
        "title": "Add assistant memory",
        "tabs": [
          {
            "id": "knowledge",
            "label": "Memory"
          }
        ],
        "fields": [
          {
            "path": "group_ids",
            "label": "Groups",
            "tab": "knowledge",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "topic",
            "label": "Topic",
            "tab": "knowledge",
            "order": 20,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "statement",
            "label": "Statement",
            "tab": "knowledge",
            "order": 30,
            "editor": "longtext",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "status",
            "label": "Status",
            "tab": "knowledge",
            "order": 40,
            "editor": "choice",
            "presets": [
              "answer",
              "pending"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          }
        ]
      }
    },
    "add_org_group_leader": {
      "type": "add_org_group_leader",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "add_org_group_leader",
            "title": "Type",
            "type": "string"
          },
          "student_id": {
            "minimum": 1,
            "title": "Student Id",
            "type": "integer"
          },
          "conversation_ids": {
            "items": {
              "type": "string"
            },
            "maxItems": 10,
            "minItems": 1,
            "title": "Conversation Ids",
            "type": "array"
          }
        },
        "required": [
          "type",
          "student_id",
          "conversation_ids"
        ],
        "title": "AddOrgGroupLeaderAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "org-governance",
        "title": "Add group leader",
        "tabs": [
          {
            "id": "member",
            "label": "Groups"
          }
        ],
        "fields": [
          {
            "path": "student_id",
            "label": "Student",
            "tab": "member",
            "order": 5,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          },
          {
            "path": "conversation_ids",
            "label": "Groups",
            "tab": "member",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          }
        ]
      }
    },
    "add_org_member": {
      "type": "add_org_member",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "add_org_member",
            "title": "Type",
            "type": "string"
          },
          "student_id": {
            "minimum": 1,
            "title": "Student Id",
            "type": "integer"
          },
          "display_title": {
            "anyOf": [
              {
                "maxLength": 64,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Display Title"
          },
          "preset_id": {
            "anyOf": [
              {
                "maxLength": 64,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Preset Id"
          },
          "powers": {
            "anyOf": [
              {
                "items": {
                  "type": "string"
                },
                "type": "array"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Powers"
          },
          "expires_at": {
            "anyOf": [
              {
                "format": "date-time",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Expires At"
          }
        },
        "required": [
          "type",
          "student_id"
        ],
        "title": "AddOrgMemberAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "org-governance",
        "title": "Add team member",
        "tabs": [
          {
            "id": "member",
            "label": "Member"
          }
        ],
        "fields": [
          {
            "path": "student_id",
            "label": "Student",
            "tab": "member",
            "order": 5,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          },
          {
            "path": "display_title",
            "label": "Role title",
            "tab": "member",
            "order": 10,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          },
          {
            "path": "preset_id",
            "label": "Permission preset",
            "tab": "member",
            "order": 20,
            "editor": "choice",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          },
          {
            "path": "powers",
            "label": "Powers",
            "tab": "member",
            "order": 30,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          },
          {
            "path": "expires_at",
            "label": "Expires at",
            "tab": "member",
            "order": 40,
            "editor": "datetime",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          }
        ]
      }
    },
    "add_session": {
      "type": "add_session",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "add_session",
            "title": "Type",
            "type": "string"
          },
          "activity_id": {
            "minimum": 1,
            "title": "Activity Id",
            "type": "integer"
          },
          "expected_version": {
            "maxLength": 64,
            "minLength": 1,
            "title": "Expected Version",
            "type": "string"
          },
          "session": {
            "$ref": "#/$defs/SessionSpec"
          }
        },
        "required": [
          "type",
          "activity_id",
          "expected_version",
          "session"
        ],
        "title": "AddSessionAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "activity-bundle",
        "title": "Add session",
        "tabs": [
          {
            "id": "event",
            "label": "Session"
          }
        ],
        "fields": [
          {
            "path": "session.session_date",
            "label": "Date",
            "tab": "event",
            "order": 10,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "session.start_time",
            "label": "Start time",
            "tab": "event",
            "order": 20,
            "editor": "datetime",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "session.end_time",
            "label": "End time",
            "tab": "event",
            "order": 30,
            "editor": "datetime",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "session.location",
            "label": "Location",
            "tab": "event",
            "order": 40,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          }
        ]
      }
    },
    "answer_group_escalation": {
      "type": "answer_group_escalation",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "answer_group_escalation",
            "title": "Type",
            "type": "string"
          },
          "group_id": {
            "title": "Group Id",
            "type": "string"
          },
          "escalation_id": {
            "minimum": 1,
            "title": "Escalation Id",
            "type": "integer"
          },
          "reply_text": {
            "maxLength": 2000,
            "minLength": 1,
            "title": "Reply Text",
            "type": "string"
          },
          "post_reply_to_group": {
            "default": true,
            "title": "Post Reply To Group",
            "type": "boolean"
          },
          "save_to_knowledge": {
            "default": true,
            "title": "Save To Knowledge",
            "type": "boolean"
          },
          "knowledge_topic": {
            "anyOf": [
              {
                "maxLength": 120,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Knowledge Topic"
          },
          "knowledge_statement": {
            "anyOf": [
              {
                "maxLength": 1000,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Knowledge Statement"
          },
          "knowledge_activity_id": {
            "anyOf": [
              {
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Knowledge Activity Id"
          }
        },
        "required": [
          "type",
          "group_id",
          "escalation_id",
          "reply_text"
        ],
        "title": "AnswerGroupEscalationAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "group-ops",
        "title": "Answer group question",
        "tabs": [
          {
            "id": "reply",
            "label": "Reply"
          },
          {
            "id": "knowledge",
            "label": "Assistant memory"
          }
        ],
        "fields": [
          {
            "path": "reply_text",
            "label": "Reply",
            "tab": "reply",
            "order": 10,
            "editor": "longtext",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "post_reply_to_group",
            "label": "Post reply to group",
            "tab": "reply",
            "order": 20,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "save_to_knowledge",
            "label": "Remember for assistant",
            "tab": "knowledge",
            "order": 10,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "knowledge_topic",
            "label": "Memory topic",
            "tab": "knowledge",
            "order": 20,
            "editor": "text",
            "presets": null,
            "visible_when": {
              "path": "save_to_knowledge",
              "equals": true
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "knowledge_statement",
            "label": "Memory statement",
            "tab": "knowledge",
            "order": 30,
            "editor": "longtext",
            "presets": null,
            "visible_when": {
              "path": "save_to_knowledge",
              "equals": true
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          }
        ]
      }
    },
    "assign_acting_president": {
      "type": "assign_acting_president",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "assign_acting_president",
            "title": "Type",
            "type": "string"
          },
          "student_id": {
            "minimum": 1,
            "title": "Student Id",
            "type": "integer"
          }
        },
        "required": [
          "type",
          "student_id"
        ],
        "title": "AssignActingPresidentAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "org-governance",
        "title": "Assign acting president",
        "tabs": [
          {
            "id": "member",
            "label": "Leadership"
          }
        ],
        "fields": [
          {
            "path": "student_id",
            "label": "Student",
            "tab": "member",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.real_president"
            ],
            "help_text": null
          }
        ]
      }
    },
    "assign_session_volunteers": {
      "type": "assign_session_volunteers",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "assign_session_volunteers",
            "title": "Type",
            "type": "string"
          },
          "activity_id": {
            "minimum": 1,
            "title": "Activity Id",
            "type": "integer"
          },
          "session_id": {
            "minimum": 1,
            "title": "Session Id",
            "type": "integer"
          },
          "student_ids": {
            "items": {
              "type": "integer"
            },
            "maxItems": 50,
            "minItems": 1,
            "title": "Student Ids",
            "type": "array"
          }
        },
        "required": [
          "type",
          "activity_id",
          "session_id",
          "student_ids"
        ],
        "title": "AssignSessionVolunteersAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "attendance",
        "title": "Assign volunteers",
        "tabs": [
          {
            "id": "volunteers",
            "label": "Volunteers"
          }
        ],
        "fields": [
          {
            "path": "student_ids",
            "label": "Volunteers",
            "tab": "volunteers",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "volunteer.manage"
            ],
            "help_text": null
          }
        ]
      }
    },
    "cancel_scheduled_action": {
      "type": "cancel_scheduled_action",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "cancel_scheduled_action",
            "title": "Type",
            "type": "string"
          },
          "scheduled_action_id": {
            "title": "Scheduled Action Id",
            "type": "string"
          },
          "expected_edit_rev": {
            "minimum": 1,
            "title": "Expected Edit Rev",
            "type": "integer"
          }
        },
        "required": [
          "type",
          "scheduled_action_id",
          "expected_edit_rev"
        ],
        "title": "CancelScheduledActionAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "schedule",
        "title": "Cancel scheduled action",
        "tabs": [
          {
            "id": "schedule",
            "label": "Schedule"
          }
        ],
        "fields": [
          {
            "path": "scheduled_action_id",
            "label": "Scheduled action",
            "tab": "schedule",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          }
        ]
      }
    },
    "create_activity_bundle": {
      "type": "create_activity_bundle",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "create_activity_bundle",
            "title": "Type",
            "type": "string"
          },
          "title": {
            "maxLength": 255,
            "minLength": 3,
            "title": "Title",
            "type": "string"
          },
          "activity_type": {
            "$ref": "#/$defs/ActivityType"
          },
          "description": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Description"
          },
          "category": {
            "anyOf": [
              {
                "maxLength": 100,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Category"
          },
          "entry_mode": {
            "$ref": "#/$defs/ActivityEntryMode",
            "default": "REGISTERED"
          },
          "registration_mode": {
            "default": "INDIVIDUAL",
            "enum": [
              "INDIVIDUAL",
              "TEAM"
            ],
            "title": "Registration Mode",
            "type": "string"
          },
          "max_participants": {
            "anyOf": [
              {
                "exclusiveMinimum": 0,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Max Participants"
          },
          "has_waitlist": {
            "default": false,
            "title": "Has Waitlist",
            "type": "boolean"
          },
          "waitlist_max": {
            "anyOf": [
              {
                "exclusiveMinimum": 0,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Waitlist Max"
          },
          "team_size_min": {
            "anyOf": [
              {
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Team Size Min"
          },
          "team_size_max": {
            "anyOf": [
              {
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Team Size Max"
          },
          "max_teams": {
            "anyOf": [
              {
                "exclusiveMinimum": 0,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Max Teams"
          },
          "max_waitlisted_teams": {
            "anyOf": [
              {
                "exclusiveMinimum": 0,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Max Waitlisted Teams"
          },
          "team_grace_seconds": {
            "anyOf": [
              {
                "exclusiveMinimum": 0,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Team Grace Seconds"
          },
          "registration_open": {
            "anyOf": [
              {
                "format": "date-time",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Registration Open"
          },
          "registration_close": {
            "anyOf": [
              {
                "format": "date-time",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Registration Close"
          },
          "priority_departments": {
            "items": {
              "type": "string"
            },
            "title": "Priority Departments",
            "type": "array"
          },
          "priority_academic_levels": {
            "items": {
              "$ref": "#/$defs/AcademicLevel"
            },
            "title": "Priority Academic Levels",
            "type": "array"
          },
          "required_platform_for_competition": {
            "anyOf": [
              {
                "$ref": "#/$defs/PlatformType"
              },
              {
                "type": "null"
              }
            ],
            "default": null
          },
          "requires_approval": {
            "default": false,
            "title": "Requires Approval",
            "type": "boolean"
          },
          "questionnaire_schema": {
            "additionalProperties": true,
            "title": "Questionnaire Schema",
            "type": "object"
          },
          "questionnaire_questions": {
            "anyOf": [
              {
                "items": {
                  "$ref": "#/$defs/QuestionnaireQuestion"
                },
                "type": "array"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Questionnaire Questions"
          },
          "reviewer_emails": {
            "items": {
              "type": "string"
            },
            "title": "Reviewer Emails",
            "type": "array"
          },
          "sessions": {
            "items": {
              "$ref": "#/$defs/SessionSpec"
            },
            "maxItems": 20,
            "title": "Sessions",
            "type": "array"
          },
          "create_group": {
            "default": true,
            "title": "Create Group",
            "type": "boolean"
          },
          "cloned_from_activity_id": {
            "anyOf": [
              {
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Cloned From Activity Id"
          },
          "role_label": {
            "anyOf": [
              {
                "maxLength": 60,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Role Label"
          },
          "publish_children": {
            "default": true,
            "title": "Publish Children",
            "type": "boolean"
          },
          "related_roles": {
            "items": {
              "$ref": "#/$defs/RelatedRoleSpec"
            },
            "maxItems": 8,
            "title": "Related Roles",
            "type": "array"
          },
          "post_publish_notice": {
            "anyOf": [
              {
                "$ref": "#/$defs/LaunchNoticeSpec"
              },
              {
                "type": "null"
              }
            ],
            "default": null
          }
        },
        "required": [
          "type",
          "title",
          "activity_type"
        ],
        "title": "CreateActivityBundleAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "activity-bundle",
        "title": "Create activity",
        "tabs": [
          {
            "id": "event",
            "label": "Event"
          },
          {
            "id": "spots",
            "label": "Spots"
          },
          {
            "id": "announcement",
            "label": "Announcement"
          }
        ],
        "fields": [
          {
            "path": "title",
            "label": "Title",
            "tab": "event",
            "order": 10,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.create"
            ],
            "help_text": null
          },
          {
            "path": "activity_type",
            "label": "Activity type",
            "tab": "event",
            "order": 20,
            "editor": "choice",
            "presets": [
              "GENERAL",
              "COMPETITION",
              "WORKSHOP",
              "SEMINAR",
              "VOLUNTEER"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "description",
            "label": "Description",
            "tab": "event",
            "order": 30,
            "editor": "longtext",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "category",
            "label": "Category",
            "tab": "event",
            "order": 40,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "role_label",
            "label": "Host role",
            "tab": "event",
            "order": 50,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "sessions[].session_date",
            "label": "Session date",
            "tab": "event",
            "order": 60,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "sessions[].start_time",
            "label": "Start time",
            "tab": "event",
            "order": 70,
            "editor": "datetime",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "sessions[].end_time",
            "label": "End time",
            "tab": "event",
            "order": 80,
            "editor": "datetime",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "sessions[].location",
            "label": "Location",
            "tab": "event",
            "order": 90,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "create_group",
            "label": "Create activity group",
            "tab": "event",
            "order": 100,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "publish_children",
            "label": "Publish linked roles",
            "tab": "event",
            "order": 110,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "entry_mode",
            "label": "Entry mode",
            "tab": "spots",
            "order": 10,
            "editor": "choice",
            "presets": [
              "REGISTERED",
              "WALK_IN"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "registration_mode",
            "label": "Registration mode",
            "tab": "spots",
            "order": 20,
            "editor": "choice",
            "presets": [
              "INDIVIDUAL",
              "TEAM"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "max_participants",
            "label": "Participants",
            "tab": "spots",
            "order": 30,
            "editor": "capacity",
            "presets": [
              20,
              40,
              60,
              100
            ],
            "visible_when": {
              "path": "registration_mode",
              "equals": "INDIVIDUAL"
            },
            "paired_waitlist_toggle_path": "has_waitlist",
            "paired_waitlist_max_path": "waitlist_max",
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "has_waitlist",
            "label": "Waitlist",
            "tab": "spots",
            "order": 40,
            "editor": "toggle",
            "presets": null,
            "visible_when": {
              "path": "registration_mode",
              "equals": "INDIVIDUAL"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "waitlist_max",
            "label": "Waitlist cap",
            "tab": "spots",
            "order": 50,
            "editor": "capacity",
            "presets": [
              10,
              20,
              30,
              50
            ],
            "visible_when": {
              "path": "has_waitlist",
              "equals": true
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "max_teams",
            "label": "Teams",
            "tab": "spots",
            "order": 60,
            "editor": "capacity",
            "presets": [
              8,
              12,
              16,
              24
            ],
            "visible_when": {
              "path": "registration_mode",
              "equals": "TEAM"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": "max_waitlisted_teams",
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "team_size_min",
            "label": "Min team size",
            "tab": "spots",
            "order": 70,
            "editor": "capacity",
            "presets": [
              2,
              3,
              4,
              5
            ],
            "visible_when": {
              "path": "registration_mode",
              "equals": "TEAM"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "team_size_max",
            "label": "Max team size",
            "tab": "spots",
            "order": 80,
            "editor": "capacity",
            "presets": [
              2,
              3,
              4,
              5
            ],
            "visible_when": {
              "path": "registration_mode",
              "equals": "TEAM"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "max_waitlisted_teams",
            "label": "Waitlisted teams",
            "tab": "spots",
            "order": 90,
            "editor": "capacity",
            "presets": [
              2,
              4,
              8
            ],
            "visible_when": {
              "path": "registration_mode",
              "equals": "TEAM"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "registration_open",
            "label": "Registration opens",
            "tab": "spots",
            "order": 100,
            "editor": "datetime",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "registration_close",
            "label": "Registration closes",
            "tab": "spots",
            "order": 110,
            "editor": "datetime",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "requires_approval",
            "label": "Require organizer approval",
            "tab": "spots",
            "order": 120,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "priority_departments",
            "label": "Priority departments",
            "tab": "spots",
            "order": 130,
            "editor": "entities",
            "presets": [
              "CST",
              "IET",
              "AI",
              "EIE",
              "OTHERS"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "priority_academic_levels",
            "label": "Priority academic levels",
            "tab": "spots",
            "order": 140,
            "editor": "entities",
            "presets": [
              "BACHELOR",
              "MASTER",
              "PHD"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "related_roles[].role_label",
            "label": "Role name",
            "tab": "spots",
            "order": 150,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "related_roles[].max_participants",
            "label": "Role participants",
            "tab": "spots",
            "order": 160,
            "editor": "capacity",
            "presets": [
              20,
              40,
              60,
              100
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": "related_roles[].has_waitlist",
            "paired_waitlist_max_path": "related_roles[].waitlist_max",
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "related_roles[].has_waitlist",
            "label": "Role waitlist",
            "tab": "spots",
            "order": 170,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "related_roles[].waitlist_max",
            "label": "Role waitlist cap",
            "tab": "spots",
            "order": 180,
            "editor": "capacity",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "post_publish_notice.conversation_ids",
            "label": "Target groups",
            "tab": "announcement",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "post_publish_notice.title",
            "label": "Announcement title",
            "tab": "announcement",
            "order": 20,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "post_publish_notice.text",
            "label": "Announcement body",
            "tab": "announcement",
            "order": 30,
            "editor": "longtext",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "post_publish_notice.include_created_group",
            "label": "Also post to new activity group",
            "tab": "announcement",
            "order": 40,
            "editor": "toggle",
            "presets": null,
            "visible_when": {
              "path": "create_group",
              "equals": true
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "post_publish_notice.save_as_knowledge",
            "label": "Save for group assistant",
            "tab": "announcement",
            "order": 50,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          }
        ]
      }
    },
    "create_attendance_window": {
      "type": "create_attendance_window",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "create_attendance_window",
            "title": "Type",
            "type": "string"
          },
          "activity_id": {
            "minimum": 1,
            "title": "Activity Id",
            "type": "integer"
          },
          "session_id": {
            "minimum": 1,
            "title": "Session Id",
            "type": "integer"
          },
          "attendance_mode": {
            "$ref": "#/$defs/AttendanceMode"
          },
          "is_live": {
            "title": "Is Live",
            "type": "boolean"
          },
          "duration_minutes": {
            "anyOf": [
              {
                "maximum": 60,
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Duration Minutes"
          },
          "opens_at": {
            "anyOf": [
              {
                "format": "date-time",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Opens At"
          },
          "closes_at": {
            "anyOf": [
              {
                "format": "date-time",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Closes At"
          }
        },
        "required": [
          "type",
          "activity_id",
          "session_id",
          "attendance_mode",
          "is_live"
        ],
        "title": "CreateAttendanceWindowAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "attendance",
        "title": "Create attendance window",
        "tabs": [
          {
            "id": "window",
            "label": "Check-in window"
          }
        ],
        "fields": [
          {
            "path": "attendance_mode",
            "label": "Check-in mode",
            "tab": "window",
            "order": 10,
            "editor": "choice",
            "presets": [
              "STATIC_QR",
              "VOLUNTEER"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "attendance.manage"
            ],
            "help_text": null
          },
          {
            "path": "is_live",
            "label": "Open immediately",
            "tab": "window",
            "order": 20,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "attendance.manage"
            ],
            "help_text": null
          },
          {
            "path": "duration_minutes",
            "label": "Duration (minutes)",
            "tab": "window",
            "order": 30,
            "editor": "offset",
            "presets": [
              15,
              30,
              45,
              60
            ],
            "visible_when": {
              "path": "is_live",
              "equals": true
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "attendance.manage"
            ],
            "help_text": null
          },
          {
            "path": "opens_at",
            "label": "Opens at",
            "tab": "window",
            "order": 40,
            "editor": "datetime",
            "presets": null,
            "visible_when": {
              "path": "is_live",
              "equals": false
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "attendance.manage"
            ],
            "help_text": null
          },
          {
            "path": "closes_at",
            "label": "Closes at",
            "tab": "window",
            "order": 50,
            "editor": "datetime",
            "presets": null,
            "visible_when": {
              "path": "is_live",
              "equals": false
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "attendance.manage"
            ],
            "help_text": null
          }
        ]
      }
    },
    "deactivate_attendance_window": {
      "type": "deactivate_attendance_window",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "deactivate_attendance_window",
            "title": "Type",
            "type": "string"
          },
          "activity_id": {
            "minimum": 1,
            "title": "Activity Id",
            "type": "integer"
          },
          "window_id": {
            "minimum": 1,
            "title": "Window Id",
            "type": "integer"
          }
        },
        "required": [
          "type",
          "activity_id",
          "window_id"
        ],
        "title": "DeactivateAttendanceWindowAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "attendance",
        "title": "Close attendance window",
        "tabs": [
          {
            "id": "window",
            "label": "Check-in window"
          }
        ],
        "fields": [
          {
            "path": "window_id",
            "label": "Window",
            "tab": "window",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "attendance.manage"
            ],
            "help_text": null
          }
        ]
      }
    },
    "delete_session": {
      "type": "delete_session",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "delete_session",
            "title": "Type",
            "type": "string"
          },
          "activity_id": {
            "minimum": 1,
            "title": "Activity Id",
            "type": "integer"
          },
          "session_id": {
            "minimum": 1,
            "title": "Session Id",
            "type": "integer"
          },
          "expected_version": {
            "maxLength": 64,
            "minLength": 1,
            "title": "Expected Version",
            "type": "string"
          }
        },
        "required": [
          "type",
          "activity_id",
          "session_id",
          "expected_version"
        ],
        "title": "DeleteSessionAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "activity-bundle",
        "title": "Remove session",
        "tabs": [
          {
            "id": "event",
            "label": "Session"
          }
        ],
        "fields": [
          {
            "path": "session_id",
            "label": "Session",
            "tab": "event",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          }
        ]
      }
    },
    "dismiss_group_escalation": {
      "type": "dismiss_group_escalation",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "dismiss_group_escalation",
            "title": "Type",
            "type": "string"
          },
          "group_id": {
            "title": "Group Id",
            "type": "string"
          },
          "escalation_id": {
            "minimum": 1,
            "title": "Escalation Id",
            "type": "integer"
          }
        },
        "required": [
          "type",
          "group_id",
          "escalation_id"
        ],
        "title": "DismissGroupEscalationAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "group-ops",
        "title": "Dismiss question",
        "tabs": [
          {
            "id": "details",
            "label": "Details"
          }
        ],
        "fields": [
          {
            "path": "escalation_id",
            "label": "Question",
            "tab": "details",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          }
        ]
      }
    },
    "extend_attendance_window": {
      "type": "extend_attendance_window",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "extend_attendance_window",
            "title": "Type",
            "type": "string"
          },
          "activity_id": {
            "minimum": 1,
            "title": "Activity Id",
            "type": "integer"
          },
          "window_id": {
            "minimum": 1,
            "title": "Window Id",
            "type": "integer"
          },
          "additional_minutes": {
            "maximum": 120,
            "minimum": 1,
            "title": "Additional Minutes",
            "type": "integer"
          }
        },
        "required": [
          "type",
          "activity_id",
          "window_id",
          "additional_minutes"
        ],
        "title": "ExtendAttendanceWindowAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "attendance",
        "title": "Extend attendance window",
        "tabs": [
          {
            "id": "window",
            "label": "Check-in window"
          }
        ],
        "fields": [
          {
            "path": "additional_minutes",
            "label": "Extra minutes",
            "tab": "window",
            "order": 10,
            "editor": "offset",
            "presets": [
              10,
              15,
              30,
              60
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "attendance.manage"
            ],
            "help_text": null
          }
        ]
      }
    },
    "post_group_notice": {
      "type": "post_group_notice",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "post_group_notice",
            "title": "Type",
            "type": "string"
          },
          "conversation_ids": {
            "items": {
              "type": "string"
            },
            "maxItems": 25,
            "minItems": 1,
            "title": "Conversation Ids",
            "type": "array"
          },
          "title": {
            "anyOf": [
              {
                "maxLength": 120,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Title"
          },
          "text": {
            "maxLength": 2000,
            "minLength": 1,
            "title": "Text",
            "type": "string"
          },
          "save_as_knowledge": {
            "default": false,
            "title": "Save As Knowledge",
            "type": "boolean"
          },
          "knowledge_topic": {
            "anyOf": [
              {
                "maxLength": 120,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Knowledge Topic"
          },
          "knowledge_statement": {
            "anyOf": [
              {
                "maxLength": 1000,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Knowledge Statement"
          },
          "knowledge_activity_id": {
            "anyOf": [
              {
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Knowledge Activity Id"
          }
        },
        "required": [
          "type",
          "conversation_ids",
          "text"
        ],
        "title": "PostGroupNoticeAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "group-ops",
        "title": "Post group notice",
        "tabs": [
          {
            "id": "announcement",
            "label": "Announcement"
          },
          {
            "id": "knowledge",
            "label": "Assistant memory"
          }
        ],
        "fields": [
          {
            "path": "conversation_ids",
            "label": "Target groups",
            "tab": "announcement",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "title",
            "label": "Title",
            "tab": "announcement",
            "order": 20,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "text",
            "label": "Message",
            "tab": "announcement",
            "order": 30,
            "editor": "longtext",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "save_as_knowledge",
            "label": "Save for group assistant",
            "tab": "knowledge",
            "order": 10,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "knowledge_topic",
            "label": "Memory topic",
            "tab": "knowledge",
            "order": 20,
            "editor": "text",
            "presets": null,
            "visible_when": {
              "path": "save_as_knowledge",
              "equals": true
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "knowledge_statement",
            "label": "Memory statement",
            "tab": "knowledge",
            "order": 30,
            "editor": "longtext",
            "presets": null,
            "visible_when": {
              "path": "save_as_knowledge",
              "equals": true
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          }
        ]
      }
    },
    "publish_activity": {
      "type": "publish_activity",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "publish_activity",
            "title": "Type",
            "type": "string"
          },
          "activity_id": {
            "minimum": 1,
            "title": "Activity Id",
            "type": "integer"
          },
          "expected_version": {
            "maxLength": 64,
            "minLength": 1,
            "title": "Expected Version",
            "type": "string"
          },
          "create_group": {
            "default": true,
            "title": "Create Group",
            "type": "boolean"
          },
          "publish_children": {
            "default": false,
            "title": "Publish Children",
            "type": "boolean"
          },
          "post_publish_notice": {
            "anyOf": [
              {
                "$ref": "#/$defs/LaunchNoticeSpec"
              },
              {
                "type": "null"
              }
            ],
            "default": null
          }
        },
        "required": [
          "type",
          "activity_id",
          "expected_version"
        ],
        "title": "PublishActivityAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "activity-bundle",
        "title": "Publish activity",
        "tabs": [
          {
            "id": "event",
            "label": "Event"
          },
          {
            "id": "announcement",
            "label": "Announcement"
          }
        ],
        "fields": [
          {
            "path": "create_group",
            "label": "Create activity group",
            "tab": "event",
            "order": 10,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.publish"
            ],
            "help_text": null
          },
          {
            "path": "publish_children",
            "label": "Publish linked roles",
            "tab": "event",
            "order": 20,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.publish"
            ],
            "help_text": null
          },
          {
            "path": "post_publish_notice.conversation_ids",
            "label": "Target groups",
            "tab": "announcement",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "post_publish_notice.title",
            "label": "Announcement title",
            "tab": "announcement",
            "order": 20,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "post_publish_notice.text",
            "label": "Announcement body",
            "tab": "announcement",
            "order": 30,
            "editor": "longtext",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "post_publish_notice.include_created_group",
            "label": "Also post to new activity group",
            "tab": "announcement",
            "order": 40,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "post_publish_notice.save_as_knowledge",
            "label": "Save for group assistant",
            "tab": "announcement",
            "order": 50,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          }
        ]
      }
    },
    "remove_group_knowledge": {
      "type": "remove_group_knowledge",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "remove_group_knowledge",
            "title": "Type",
            "type": "string"
          },
          "group_id": {
            "title": "Group Id",
            "type": "string"
          },
          "item_id": {
            "minimum": 1,
            "title": "Item Id",
            "type": "integer"
          }
        },
        "required": [
          "type",
          "group_id",
          "item_id"
        ],
        "title": "RemoveGroupKnowledgeAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "group-ops",
        "title": "Remove assistant memory",
        "tabs": [
          {
            "id": "knowledge",
            "label": "Memory"
          }
        ],
        "fields": [
          {
            "path": "item_id",
            "label": "Memory item",
            "tab": "knowledge",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          }
        ]
      }
    },
    "remove_org_member": {
      "type": "remove_org_member",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "remove_org_member",
            "title": "Type",
            "type": "string"
          },
          "student_id": {
            "minimum": 1,
            "title": "Student Id",
            "type": "integer"
          }
        },
        "required": [
          "type",
          "student_id"
        ],
        "title": "RemoveOrgMemberAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "org-governance",
        "title": "Remove team member",
        "tabs": [
          {
            "id": "member",
            "label": "Member"
          }
        ],
        "fields": [
          {
            "path": "student_id",
            "label": "Member",
            "tab": "member",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          }
        ]
      }
    },
    "remove_session_volunteer": {
      "type": "remove_session_volunteer",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "remove_session_volunteer",
            "title": "Type",
            "type": "string"
          },
          "activity_id": {
            "minimum": 1,
            "title": "Activity Id",
            "type": "integer"
          },
          "session_id": {
            "minimum": 1,
            "title": "Session Id",
            "type": "integer"
          },
          "student_id": {
            "minimum": 1,
            "title": "Student Id",
            "type": "integer"
          }
        },
        "required": [
          "type",
          "activity_id",
          "session_id",
          "student_id"
        ],
        "title": "RemoveSessionVolunteerAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "attendance",
        "title": "Remove volunteer",
        "tabs": [
          {
            "id": "volunteers",
            "label": "Volunteers"
          }
        ],
        "fields": [
          {
            "path": "student_id",
            "label": "Volunteer",
            "tab": "volunteers",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "volunteer.manage"
            ],
            "help_text": null
          }
        ]
      }
    },
    "reschedule_scheduled_action": {
      "type": "reschedule_scheduled_action",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "reschedule_scheduled_action",
            "title": "Type",
            "type": "string"
          },
          "scheduled_action_id": {
            "title": "Scheduled Action Id",
            "type": "string"
          },
          "expected_edit_rev": {
            "minimum": 1,
            "title": "Expected Edit Rev",
            "type": "integer"
          },
          "trigger": {
            "anyOf": [
              {
                "discriminator": {
                  "mapping": {
                    "at_time": "#/$defs/AtTimeTrigger",
                    "relative_to_event": "#/$defs/RelativeToEventTrigger"
                  },
                  "propertyName": "type"
                },
                "oneOf": [
                  {
                    "$ref": "#/$defs/AtTimeTrigger"
                  },
                  {
                    "$ref": "#/$defs/RelativeToEventTrigger"
                  }
                ]
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Trigger"
          },
          "delay_minutes": {
            "anyOf": [
              {
                "maximum": 10080,
                "minimum": 0,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Delay Minutes"
          },
          "updated_notice_title": {
            "anyOf": [
              {
                "maxLength": 120,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Updated Notice Title"
          },
          "updated_notice_text": {
            "anyOf": [
              {
                "maxLength": 2000,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Updated Notice Text"
          }
        },
        "required": [
          "type",
          "scheduled_action_id",
          "expected_edit_rev"
        ],
        "title": "RescheduleScheduledActionAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "schedule",
        "title": "Reschedule action",
        "tabs": [
          {
            "id": "schedule",
            "label": "Schedule"
          },
          {
            "id": "details",
            "label": "Details"
          }
        ],
        "fields": [
          {
            "path": "trigger.run_at",
            "label": "New time",
            "tab": "schedule",
            "order": 10,
            "editor": "datetime",
            "presets": null,
            "visible_when": {
              "path": "trigger.type",
              "equals": "at_time"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "trigger.anchor",
            "label": "Relative anchor",
            "tab": "schedule",
            "order": 20,
            "editor": "choice",
            "presets": [
              "activity_start",
              "activity_end",
              "registration_open",
              "registration_close",
              "session_start",
              "session_end"
            ],
            "visible_when": {
              "path": "trigger.type",
              "equals": "relative_to_event"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "trigger.offset_minutes",
            "label": "Offset",
            "tab": "schedule",
            "order": 30,
            "editor": "offset",
            "presets": [
              -1440,
              -180,
              -60,
              -30,
              0,
              15
            ],
            "visible_when": {
              "path": "trigger.type",
              "equals": "relative_to_event"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "delay_minutes",
            "label": "Delay after parent step",
            "tab": "schedule",
            "order": 40,
            "editor": "offset",
            "presets": [
              0,
              5,
              15,
              30,
              60
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "updated_notice_title",
            "label": "Updated notice title",
            "tab": "details",
            "order": 10,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "updated_notice_text",
            "label": "Updated notice text",
            "tab": "details",
            "order": 20,
            "editor": "longtext",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          }
        ]
      }
    },
    "resolve_group_conflict": {
      "type": "resolve_group_conflict",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "resolve_group_conflict",
            "title": "Type",
            "type": "string"
          },
          "group_id": {
            "title": "Group Id",
            "type": "string"
          },
          "conflict_id": {
            "minimum": 1,
            "title": "Conflict Id",
            "type": "integer"
          },
          "resolution_action": {
            "enum": [
              "choose_item",
              "confirm_core"
            ],
            "title": "Resolution Action",
            "type": "string"
          },
          "winning_item_id": {
            "anyOf": [
              {
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Winning Item Id"
          },
          "post_clarification_to_group": {
            "default": false,
            "title": "Post Clarification To Group",
            "type": "boolean"
          },
          "clarification_text": {
            "anyOf": [
              {
                "maxLength": 2000,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Clarification Text"
          }
        },
        "required": [
          "type",
          "group_id",
          "conflict_id",
          "resolution_action"
        ],
        "title": "ResolveGroupConflictAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "group-ops",
        "title": "Resolve conflict",
        "tabs": [
          {
            "id": "resolution",
            "label": "Resolution"
          }
        ],
        "fields": [
          {
            "path": "group_id",
            "label": "Group",
            "tab": "resolution",
            "order": 5,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "conflict_id",
            "label": "Conflict",
            "tab": "resolution",
            "order": 8,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "resolution_action",
            "label": "Resolution",
            "tab": "resolution",
            "order": 10,
            "editor": "choice",
            "presets": [
              "choose_item",
              "confirm_core"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "winning_item_id",
            "label": "Winning statement",
            "tab": "resolution",
            "order": 15,
            "editor": "entities",
            "presets": null,
            "visible_when": {
              "path": "resolution_action",
              "equals": "choose_item"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "post_clarification_to_group",
            "label": "Post clarification to group",
            "tab": "resolution",
            "order": 20,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "clarification_text",
            "label": "Clarification",
            "tab": "resolution",
            "order": 30,
            "editor": "longtext",
            "presets": null,
            "visible_when": {
              "path": "post_clarification_to_group",
              "equals": true
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          }
        ]
      }
    },
    "resume_scheduled_action": {
      "type": "resume_scheduled_action",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "resume_scheduled_action",
            "title": "Type",
            "type": "string"
          },
          "scheduled_action_id": {
            "title": "Scheduled Action Id",
            "type": "string"
          },
          "expected_edit_rev": {
            "minimum": 1,
            "title": "Expected Edit Rev",
            "type": "integer"
          },
          "trigger": {
            "anyOf": [
              {
                "discriminator": {
                  "mapping": {
                    "at_time": "#/$defs/AtTimeTrigger",
                    "relative_to_event": "#/$defs/RelativeToEventTrigger"
                  },
                  "propertyName": "type"
                },
                "oneOf": [
                  {
                    "$ref": "#/$defs/AtTimeTrigger"
                  },
                  {
                    "$ref": "#/$defs/RelativeToEventTrigger"
                  }
                ]
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Trigger"
          },
          "updated_notice_title": {
            "anyOf": [
              {
                "maxLength": 120,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Updated Notice Title"
          },
          "updated_notice_text": {
            "anyOf": [
              {
                "maxLength": 2000,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Updated Notice Text"
          }
        },
        "required": [
          "type",
          "scheduled_action_id",
          "expected_edit_rev"
        ],
        "title": "ResumeScheduledActionAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "schedule",
        "title": "Resume scheduled action",
        "tabs": [
          {
            "id": "schedule",
            "label": "Schedule"
          },
          {
            "id": "details",
            "label": "Details"
          }
        ],
        "fields": [
          {
            "path": "trigger.run_at",
            "label": "New time",
            "tab": "schedule",
            "order": 10,
            "editor": "datetime",
            "presets": null,
            "visible_when": {
              "path": "trigger.type",
              "equals": "at_time"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "trigger.anchor",
            "label": "Relative anchor",
            "tab": "schedule",
            "order": 15,
            "editor": "choice",
            "presets": [
              "activity_start",
              "activity_end",
              "registration_open",
              "registration_close",
              "session_start",
              "session_end"
            ],
            "visible_when": {
              "path": "trigger.type",
              "equals": "relative_to_event"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "trigger.offset_minutes",
            "label": "Offset",
            "tab": "schedule",
            "order": 20,
            "editor": "offset",
            "presets": null,
            "visible_when": {
              "path": "trigger.type",
              "equals": "relative_to_event"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "updated_notice_title",
            "label": "Updated notice title",
            "tab": "details",
            "order": 10,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "updated_notice_text",
            "label": "Updated notice text",
            "tab": "details",
            "order": 20,
            "editor": "longtext",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          }
        ]
      }
    },
    "revoke_acting_president": {
      "type": "revoke_acting_president",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "revoke_acting_president",
            "title": "Type",
            "type": "string"
          },
          "student_id": {
            "minimum": 1,
            "title": "Student Id",
            "type": "integer"
          }
        },
        "required": [
          "type",
          "student_id"
        ],
        "title": "RevokeActingPresidentAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "org-governance",
        "title": "Revoke acting president",
        "tabs": [
          {
            "id": "member",
            "label": "Leadership"
          }
        ],
        "fields": [
          {
            "path": "student_id",
            "label": "Student",
            "tab": "member",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.real_president"
            ],
            "help_text": null
          }
        ]
      }
    },
    "schedule_action": {
      "type": "schedule_action",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "schedule_action",
            "title": "Type",
            "type": "string"
          },
          "step_ref": {
            "anyOf": [
              {
                "pattern": "^[a-z0-9_-]{1,32}$",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Step Ref"
          },
          "title": {
            "maxLength": 160,
            "minLength": 1,
            "title": "Title",
            "type": "string"
          },
          "trigger": {
            "discriminator": {
              "mapping": {
                "after_schedule": "#/$defs/AfterScheduleTrigger",
                "at_time": "#/$defs/AtTimeTrigger",
                "relative_to_event": "#/$defs/RelativeToEventTrigger"
              },
              "propertyName": "type"
            },
            "oneOf": [
              {
                "$ref": "#/$defs/AtTimeTrigger"
              },
              {
                "$ref": "#/$defs/RelativeToEventTrigger"
              },
              {
                "$ref": "#/$defs/AfterScheduleTrigger"
              }
            ],
            "title": "Trigger"
          },
          "action": {
            "discriminator": {
              "mapping": {
                "activate_attendance_window": "#/$defs/ActivateAttendanceWindowAction",
                "add_group_knowledge": "#/$defs/AddGroupKnowledgeAction",
                "add_session": "#/$defs/AddSessionAction",
                "assign_session_volunteers": "#/$defs/AssignSessionVolunteersAction",
                "create_attendance_window": "#/$defs/CreateAttendanceWindowAction",
                "deactivate_attendance_window": "#/$defs/DeactivateAttendanceWindowAction",
                "extend_attendance_window": "#/$defs/ExtendAttendanceWindowAction",
                "post_group_notice": "#/$defs/SchedulablePostGroupNoticeAction",
                "publish_activity": "#/$defs/PublishActivityAction",
                "remove_group_knowledge": "#/$defs/RemoveGroupKnowledgeAction",
                "remove_session_volunteer": "#/$defs/RemoveSessionVolunteerAction",
                "update_activity": "#/$defs/UpdateActivityAction",
                "update_group_knowledge": "#/$defs/UpdateGroupKnowledgeAction",
                "update_session": "#/$defs/UpdateSessionAction"
              },
              "propertyName": "type"
            },
            "oneOf": [
              {
                "$ref": "#/$defs/SchedulablePostGroupNoticeAction"
              },
              {
                "$ref": "#/$defs/PublishActivityAction"
              },
              {
                "$ref": "#/$defs/UpdateActivityAction"
              },
              {
                "$ref": "#/$defs/AddSessionAction"
              },
              {
                "$ref": "#/$defs/UpdateSessionAction"
              },
              {
                "$ref": "#/$defs/CreateAttendanceWindowAction"
              },
              {
                "$ref": "#/$defs/ExtendAttendanceWindowAction"
              },
              {
                "$ref": "#/$defs/ActivateAttendanceWindowAction"
              },
              {
                "$ref": "#/$defs/DeactivateAttendanceWindowAction"
              },
              {
                "$ref": "#/$defs/AssignSessionVolunteersAction"
              },
              {
                "$ref": "#/$defs/RemoveSessionVolunteerAction"
              },
              {
                "$ref": "#/$defs/AddGroupKnowledgeAction"
              },
              {
                "$ref": "#/$defs/UpdateGroupKnowledgeAction"
              },
              {
                "$ref": "#/$defs/RemoveGroupKnowledgeAction"
              }
            ],
            "title": "Action"
          },
          "stale_policy": {
            "anyOf": [
              {
                "enum": [
                  "pause_on_change",
                  "auto_shift_only"
                ],
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Stale Policy"
          }
        },
        "required": [
          "type",
          "title",
          "trigger",
          "action"
        ],
        "title": "ScheduleActionAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "schedule",
        "title": "Schedule action",
        "tabs": [
          {
            "id": "schedule",
            "label": "Schedule"
          },
          {
            "id": "details",
            "label": "Details"
          }
        ],
        "fields": [
          {
            "path": "title",
            "label": "Step title",
            "tab": "schedule",
            "order": 10,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "trigger.run_at",
            "label": "Run at",
            "tab": "schedule",
            "order": 20,
            "editor": "datetime",
            "presets": null,
            "visible_when": {
              "path": "trigger.type",
              "equals": "at_time"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "trigger.anchor",
            "label": "Relative anchor",
            "tab": "schedule",
            "order": 30,
            "editor": "choice",
            "presets": [
              "activity_start",
              "activity_end",
              "registration_open",
              "registration_close",
              "session_start",
              "session_end"
            ],
            "visible_when": {
              "path": "trigger.type",
              "equals": "relative_to_event"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "trigger.offset_minutes",
            "label": "Offset",
            "tab": "schedule",
            "order": 40,
            "editor": "offset",
            "presets": [
              -1440,
              -180,
              -60,
              -30,
              0,
              15
            ],
            "visible_when": {
              "path": "trigger.type",
              "equals": "relative_to_event"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "trigger.delay_minutes",
            "label": "Delay after previous step",
            "tab": "schedule",
            "order": 50,
            "editor": "offset",
            "presets": [
              0,
              5,
              15,
              30,
              60
            ],
            "visible_when": {
              "path": "trigger.type",
              "equals": "after_schedule"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "stale_policy",
            "label": "If activity changes",
            "tab": "details",
            "order": 10,
            "editor": "choice",
            "presets": [
              "pause_on_change",
              "auto_shift_only"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "action.conversation_ids",
            "label": "Target groups",
            "tab": "details",
            "order": 20,
            "editor": "entities",
            "presets": null,
            "visible_when": {
              "path": "action.type",
              "equals": "post_group_notice"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "action.title",
            "label": "Notice title",
            "tab": "details",
            "order": 30,
            "editor": "text",
            "presets": null,
            "visible_when": {
              "path": "action.type",
              "equals": "post_group_notice"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "action.text",
            "label": "Notice body",
            "tab": "details",
            "order": 40,
            "editor": "longtext",
            "presets": null,
            "visible_when": {
              "path": "action.type",
              "equals": "post_group_notice"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_notice.send"
            ],
            "help_text": null
          },
          {
            "path": "action.create_group",
            "label": "Create activity group",
            "tab": "details",
            "order": 50,
            "editor": "toggle",
            "presets": null,
            "visible_when": {
              "path": "action.type",
              "equals": "publish_activity"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.publish"
            ],
            "help_text": null
          }
        ]
      }
    },
    "submit_president_request": {
      "type": "submit_president_request",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "submit_president_request",
            "title": "Type",
            "type": "string"
          },
          "reason": {
            "maxLength": 500,
            "minLength": 1,
            "title": "Reason",
            "type": "string"
          },
          "requested_action": {
            "discriminator": {
              "mapping": {
                "add_org_group_leader": "#/$defs/GroupLeaderRequestPayload",
                "grant_org_member_powers": "#/$defs/GrantPowerRequestPayload",
                "post_group_notice": "#/$defs/PostNoticeRequestPayload",
                "publish_activity": "#/$defs/PublishActivityRequestPayload",
                "schedule_action": "#/$defs/ScheduleActionRequestPayload"
              },
              "propertyName": "type"
            },
            "oneOf": [
              {
                "$ref": "#/$defs/PublishActivityRequestPayload"
              },
              {
                "$ref": "#/$defs/GrantPowerRequestPayload"
              },
              {
                "$ref": "#/$defs/GroupLeaderRequestPayload"
              },
              {
                "$ref": "#/$defs/PostNoticeRequestPayload"
              },
              {
                "$ref": "#/$defs/ScheduleActionRequestPayload"
              }
            ],
            "title": "Requested Action"
          }
        },
        "required": [
          "type",
          "reason",
          "requested_action"
        ],
        "title": "SubmitPresidentRequestAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "org-governance",
        "title": "Request president approval",
        "tabs": [
          {
            "id": "request",
            "label": "Request"
          },
          {
            "id": "details",
            "label": "Details"
          }
        ],
        "fields": [
          {
            "path": "reason",
            "label": "Reason for request",
            "tab": "request",
            "order": 10,
            "editor": "longtext",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "requested_action.conversation_ids",
            "label": "Target groups",
            "tab": "details",
            "order": 10,
            "editor": "entities",
            "presets": null,
            "visible_when": {
              "path": "requested_action.type",
              "equals": "post_group_notice"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "requested_action.title",
            "label": "Title",
            "tab": "details",
            "order": 20,
            "editor": "text",
            "presets": null,
            "visible_when": {
              "path": "requested_action.type",
              "equals": "post_group_notice"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "requested_action.text",
            "label": "Message",
            "tab": "details",
            "order": 30,
            "editor": "longtext",
            "presets": null,
            "visible_when": {
              "path": "requested_action.type",
              "equals": "post_group_notice"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "requested_action.preset_id",
            "label": "Requested preset",
            "tab": "details",
            "order": 40,
            "editor": "choice",
            "presets": null,
            "visible_when": {
              "path": "requested_action.type",
              "equals": "grant_org_member_powers"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          },
          {
            "path": "requested_action.powers",
            "label": "Requested powers",
            "tab": "details",
            "order": 50,
            "editor": "entities",
            "presets": null,
            "visible_when": {
              "path": "requested_action.type",
              "equals": "grant_org_member_powers"
            },
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": null,
            "help_text": null
          }
        ]
      }
    },
    "update_activity": {
      "type": "update_activity",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "update_activity",
            "title": "Type",
            "type": "string"
          },
          "activity_id": {
            "minimum": 1,
            "title": "Activity Id",
            "type": "integer"
          },
          "expected_version": {
            "maxLength": 64,
            "minLength": 1,
            "title": "Expected Version",
            "type": "string"
          },
          "patch": {
            "$ref": "#/$defs/ActivityUpdateRequest"
          }
        },
        "required": [
          "type",
          "activity_id",
          "expected_version",
          "patch"
        ],
        "title": "UpdateActivityAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "activity-bundle",
        "title": "Update activity",
        "tabs": [
          {
            "id": "event",
            "label": "Event"
          },
          {
            "id": "spots",
            "label": "Spots"
          }
        ],
        "fields": [
          {
            "path": "patch.title",
            "label": "Title",
            "tab": "event",
            "order": 10,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "patch.description",
            "label": "Description",
            "tab": "event",
            "order": 20,
            "editor": "longtext",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "patch.category",
            "label": "Category",
            "tab": "event",
            "order": 30,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "patch.type",
            "label": "Activity type",
            "tab": "event",
            "order": 40,
            "editor": "choice",
            "presets": [
              "GENERAL",
              "COMPETITION",
              "WORKSHOP",
              "SEMINAR",
              "VOLUNTEER"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "patch.role_label",
            "label": "Role label",
            "tab": "event",
            "order": 50,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "patch.entry_mode",
            "label": "Entry mode",
            "tab": "spots",
            "order": 10,
            "editor": "choice",
            "presets": [
              "REGISTERED",
              "WALK_IN"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "patch.max_participants",
            "label": "Participants",
            "tab": "spots",
            "order": 20,
            "editor": "capacity",
            "presets": [
              20,
              40,
              60,
              100
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": "patch.has_waitlist",
            "paired_waitlist_max_path": "patch.waitlist_max",
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "patch.has_waitlist",
            "label": "Waitlist",
            "tab": "spots",
            "order": 30,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "patch.waitlist_max",
            "label": "Waitlist cap",
            "tab": "spots",
            "order": 40,
            "editor": "capacity",
            "presets": [
              10,
              20,
              30
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "patch.registration_open",
            "label": "Registration opens",
            "tab": "spots",
            "order": 50,
            "editor": "datetime",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "patch.registration_close",
            "label": "Registration closes",
            "tab": "spots",
            "order": 60,
            "editor": "datetime",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "patch.requires_approval",
            "label": "Require organizer approval",
            "tab": "spots",
            "order": 70,
            "editor": "toggle",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          }
        ]
      }
    },
    "update_group_knowledge": {
      "type": "update_group_knowledge",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "update_group_knowledge",
            "title": "Type",
            "type": "string"
          },
          "group_id": {
            "title": "Group Id",
            "type": "string"
          },
          "item_id": {
            "minimum": 1,
            "title": "Item Id",
            "type": "integer"
          },
          "topic": {
            "anyOf": [
              {
                "maxLength": 120,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Topic"
          },
          "statement": {
            "anyOf": [
              {
                "maxLength": 1000,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Statement"
          },
          "status": {
            "anyOf": [
              {
                "enum": [
                  "answer",
                  "pending"
                ],
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Status"
          },
          "activity_id": {
            "anyOf": [
              {
                "minimum": 1,
                "type": "integer"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Activity Id"
          }
        },
        "required": [
          "type",
          "group_id",
          "item_id"
        ],
        "title": "UpdateGroupKnowledgeAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "group-ops",
        "title": "Update assistant memory",
        "tabs": [
          {
            "id": "knowledge",
            "label": "Memory"
          }
        ],
        "fields": [
          {
            "path": "topic",
            "label": "Topic",
            "tab": "knowledge",
            "order": 10,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "statement",
            "label": "Statement",
            "tab": "knowledge",
            "order": 20,
            "editor": "longtext",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          },
          {
            "path": "status",
            "label": "Status",
            "tab": "knowledge",
            "order": 30,
            "editor": "choice",
            "presets": [
              "answer",
              "pending"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "group_assistant.manage"
            ],
            "help_text": null
          }
        ]
      }
    },
    "update_org_member_powers": {
      "type": "update_org_member_powers",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "update_org_member_powers",
            "title": "Type",
            "type": "string"
          },
          "student_id": {
            "minimum": 1,
            "title": "Student Id",
            "type": "integer"
          },
          "mode": {
            "default": "replace",
            "enum": [
              "replace",
              "add",
              "revoke"
            ],
            "title": "Mode",
            "type": "string"
          },
          "preset_id": {
            "anyOf": [
              {
                "maxLength": 64,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Preset Id"
          },
          "powers": {
            "anyOf": [
              {
                "items": {
                  "type": "string"
                },
                "type": "array"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Powers"
          },
          "expires_at": {
            "anyOf": [
              {
                "format": "date-time",
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "default": null,
            "title": "Expires At"
          }
        },
        "required": [
          "type",
          "student_id"
        ],
        "title": "UpdateOrgMemberPowersAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "org-governance",
        "title": "Update member powers",
        "tabs": [
          {
            "id": "member",
            "label": "Powers"
          }
        ],
        "fields": [
          {
            "path": "student_id",
            "label": "Member",
            "tab": "member",
            "order": 5,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          },
          {
            "path": "mode",
            "label": "Change mode",
            "tab": "member",
            "order": 10,
            "editor": "choice",
            "presets": [
              "replace",
              "add",
              "revoke"
            ],
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          },
          {
            "path": "preset_id",
            "label": "Permission preset",
            "tab": "member",
            "order": 20,
            "editor": "choice",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          },
          {
            "path": "powers",
            "label": "Powers",
            "tab": "member",
            "order": 30,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          },
          {
            "path": "expires_at",
            "label": "Expires at",
            "tab": "member",
            "order": 40,
            "editor": "datetime",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          }
        ]
      }
    },
    "update_org_member_title": {
      "type": "update_org_member_title",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "update_org_member_title",
            "title": "Type",
            "type": "string"
          },
          "student_id": {
            "minimum": 1,
            "title": "Student Id",
            "type": "integer"
          },
          "display_title": {
            "anyOf": [
              {
                "maxLength": 64,
                "type": "string"
              },
              {
                "type": "null"
              }
            ],
            "title": "Display Title"
          }
        },
        "required": [
          "type",
          "student_id",
          "display_title"
        ],
        "title": "UpdateOrgMemberTitleAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "org-governance",
        "title": "Update member title",
        "tabs": [
          {
            "id": "member",
            "label": "Member"
          }
        ],
        "fields": [
          {
            "path": "student_id",
            "label": "Member",
            "tab": "member",
            "order": 5,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          },
          {
            "path": "display_title",
            "label": "Role title",
            "tab": "member",
            "order": 10,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "org.manage_members"
            ],
            "help_text": null
          }
        ]
      }
    },
    "update_session": {
      "type": "update_session",
      "schema": {
        "additionalProperties": false,
        "properties": {
          "type": {
            "const": "update_session",
            "title": "Type",
            "type": "string"
          },
          "activity_id": {
            "minimum": 1,
            "title": "Activity Id",
            "type": "integer"
          },
          "session_id": {
            "minimum": 1,
            "title": "Session Id",
            "type": "integer"
          },
          "expected_version": {
            "maxLength": 64,
            "minLength": 1,
            "title": "Expected Version",
            "type": "string"
          },
          "session": {
            "$ref": "#/$defs/SessionSpec"
          }
        },
        "required": [
          "type",
          "activity_id",
          "session_id",
          "expected_version",
          "session"
        ],
        "title": "UpdateSessionAction",
        "type": "object"
      },
      "ui_hints": {
        "family": "activity-bundle",
        "title": "Update session",
        "tabs": [
          {
            "id": "event",
            "label": "Session"
          }
        ],
        "fields": [
          {
            "path": "session_id",
            "label": "Session",
            "tab": "event",
            "order": 5,
            "editor": "entities",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "session.session_date",
            "label": "Date",
            "tab": "event",
            "order": 10,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "session.start_time",
            "label": "Start time",
            "tab": "event",
            "order": 20,
            "editor": "datetime",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "session.end_time",
            "label": "End time",
            "tab": "event",
            "order": 30,
            "editor": "datetime",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          },
          {
            "path": "session.location",
            "label": "Location",
            "tab": "event",
            "order": 40,
            "editor": "text",
            "presets": null,
            "visible_when": null,
            "paired_waitlist_toggle_path": null,
            "paired_waitlist_max_path": null,
            "lock_when_missing_powers": [
              "activity.edit"
            ],
            "help_text": null
          }
        ]
      }
    }
  },
  "defs": {
    "AcademicLevel": {
      "enum": [
        "BACHELOR",
        "MASTER",
        "PHD"
      ],
      "title": "AcademicLevel",
      "type": "string"
    },
    "ActivateAttendanceWindowAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "activate_attendance_window",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "window_id": {
          "minimum": 1,
          "title": "Window Id",
          "type": "integer"
        }
      },
      "required": [
        "type",
        "activity_id",
        "window_id"
      ],
      "title": "ActivateAttendanceWindowAction",
      "type": "object"
    },
    "ActivityEntryMode": {
      "enum": [
        "REGISTERED",
        "WALK_IN"
      ],
      "title": "ActivityEntryMode",
      "type": "string"
    },
    "ActivityType": {
      "description": "Types of activities.",
      "enum": [
        "GENERAL",
        "COMPETITION",
        "WORKSHOP",
        "SEMINAR",
        "VOLUNTEER"
      ],
      "title": "ActivityType",
      "type": "string"
    },
    "ActivityUpdateRequest": {
      "additionalProperties": false,
      "description": "Strict partial update schema for `PATCH /api/activities/{activity_id}` and `update_activity`.",
      "properties": {
        "title": {
          "anyOf": [
            {
              "maxLength": 255,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Title"
        },
        "role_label": {
          "anyOf": [
            {
              "maxLength": 60,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Role Label"
        },
        "description": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Description"
        },
        "category": {
          "anyOf": [
            {
              "maxLength": 100,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Category"
        },
        "type": {
          "anyOf": [
            {
              "$ref": "#/$defs/ActivityType"
            },
            {
              "type": "null"
            }
          ],
          "default": null
        },
        "entry_mode": {
          "anyOf": [
            {
              "$ref": "#/$defs/ActivityEntryMode"
            },
            {
              "type": "null"
            }
          ],
          "default": null
        },
        "max_participants": {
          "anyOf": [
            {
              "exclusiveMinimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Max Participants"
        },
        "has_waitlist": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Has Waitlist"
        },
        "waitlist_max": {
          "anyOf": [
            {
              "exclusiveMinimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Waitlist Max"
        },
        "registration_open": {
          "anyOf": [
            {
              "format": "date-time",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Registration Open"
        },
        "registration_close": {
          "anyOf": [
            {
              "format": "date-time",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Registration Close"
        },
        "priority_departments": {
          "anyOf": [
            {
              "items": {
                "type": "string"
              },
              "type": "array"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Priority Departments"
        },
        "priority_academic_levels": {
          "anyOf": [
            {
              "items": {
                "$ref": "#/$defs/AcademicLevel"
              },
              "type": "array"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Priority Academic Levels"
        },
        "required_platform_for_competition": {
          "anyOf": [
            {
              "$ref": "#/$defs/PlatformType"
            },
            {
              "type": "null"
            }
          ],
          "default": null
        },
        "requires_approval": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Requires Approval"
        },
        "questionnaire_schema": {
          "anyOf": [
            {
              "additionalProperties": true,
              "type": "object"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Questionnaire Schema"
        },
        "reviewer_emails": {
          "anyOf": [
            {
              "items": {
                "type": "string"
              },
              "type": "array"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Reviewer Emails"
        }
      },
      "title": "ActivityUpdateRequest",
      "type": "object"
    },
    "AddGroupKnowledgeAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "add_group_knowledge",
          "title": "Type",
          "type": "string"
        },
        "group_ids": {
          "items": {
            "type": "string"
          },
          "maxItems": 10,
          "minItems": 1,
          "title": "Group Ids",
          "type": "array"
        },
        "topic": {
          "maxLength": 120,
          "minLength": 1,
          "title": "Topic",
          "type": "string"
        },
        "statement": {
          "maxLength": 1000,
          "minLength": 1,
          "title": "Statement",
          "type": "string"
        },
        "status": {
          "default": "answer",
          "enum": [
            "answer",
            "pending"
          ],
          "title": "Status",
          "type": "string"
        },
        "activity_id": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Activity Id"
        }
      },
      "required": [
        "type",
        "group_ids",
        "topic",
        "statement"
      ],
      "title": "AddGroupKnowledgeAction",
      "type": "object"
    },
    "AddOrgGroupLeaderAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "add_org_group_leader",
          "title": "Type",
          "type": "string"
        },
        "student_id": {
          "minimum": 1,
          "title": "Student Id",
          "type": "integer"
        },
        "conversation_ids": {
          "items": {
            "type": "string"
          },
          "maxItems": 10,
          "minItems": 1,
          "title": "Conversation Ids",
          "type": "array"
        }
      },
      "required": [
        "type",
        "student_id",
        "conversation_ids"
      ],
      "title": "AddOrgGroupLeaderAction",
      "type": "object"
    },
    "AddOrgMemberAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "add_org_member",
          "title": "Type",
          "type": "string"
        },
        "student_id": {
          "minimum": 1,
          "title": "Student Id",
          "type": "integer"
        },
        "display_title": {
          "anyOf": [
            {
              "maxLength": 64,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Display Title"
        },
        "preset_id": {
          "anyOf": [
            {
              "maxLength": 64,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Preset Id"
        },
        "powers": {
          "anyOf": [
            {
              "items": {
                "type": "string"
              },
              "type": "array"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Powers"
        },
        "expires_at": {
          "anyOf": [
            {
              "format": "date-time",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Expires At"
        }
      },
      "required": [
        "type",
        "student_id"
      ],
      "title": "AddOrgMemberAction",
      "type": "object"
    },
    "AddSessionAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "add_session",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "expected_version": {
          "maxLength": 64,
          "minLength": 1,
          "title": "Expected Version",
          "type": "string"
        },
        "session": {
          "$ref": "#/$defs/SessionSpec"
        }
      },
      "required": [
        "type",
        "activity_id",
        "expected_version",
        "session"
      ],
      "title": "AddSessionAction",
      "type": "object"
    },
    "AfterScheduleTrigger": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "after_schedule",
          "title": "Type",
          "type": "string"
        },
        "depends_on_ref": {
          "pattern": "^[a-z0-9_-]{1,32}$",
          "title": "Depends On Ref",
          "type": "string"
        },
        "delay_minutes": {
          "default": 0,
          "maximum": 10080,
          "minimum": 0,
          "title": "Delay Minutes",
          "type": "integer"
        }
      },
      "required": [
        "type",
        "depends_on_ref"
      ],
      "title": "AfterScheduleTrigger",
      "type": "object"
    },
    "AnswerGroupEscalationAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "answer_group_escalation",
          "title": "Type",
          "type": "string"
        },
        "group_id": {
          "title": "Group Id",
          "type": "string"
        },
        "escalation_id": {
          "minimum": 1,
          "title": "Escalation Id",
          "type": "integer"
        },
        "reply_text": {
          "maxLength": 2000,
          "minLength": 1,
          "title": "Reply Text",
          "type": "string"
        },
        "post_reply_to_group": {
          "default": true,
          "title": "Post Reply To Group",
          "type": "boolean"
        },
        "save_to_knowledge": {
          "default": true,
          "title": "Save To Knowledge",
          "type": "boolean"
        },
        "knowledge_topic": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Topic"
        },
        "knowledge_statement": {
          "anyOf": [
            {
              "maxLength": 1000,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Statement"
        },
        "knowledge_activity_id": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Activity Id"
        }
      },
      "required": [
        "type",
        "group_id",
        "escalation_id",
        "reply_text"
      ],
      "title": "AnswerGroupEscalationAction",
      "type": "object"
    },
    "AssignActingPresidentAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "assign_acting_president",
          "title": "Type",
          "type": "string"
        },
        "student_id": {
          "minimum": 1,
          "title": "Student Id",
          "type": "integer"
        }
      },
      "required": [
        "type",
        "student_id"
      ],
      "title": "AssignActingPresidentAction",
      "type": "object"
    },
    "AssignSessionVolunteersAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "assign_session_volunteers",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "session_id": {
          "minimum": 1,
          "title": "Session Id",
          "type": "integer"
        },
        "student_ids": {
          "items": {
            "type": "integer"
          },
          "maxItems": 50,
          "minItems": 1,
          "title": "Student Ids",
          "type": "array"
        }
      },
      "required": [
        "type",
        "activity_id",
        "session_id",
        "student_ids"
      ],
      "title": "AssignSessionVolunteersAction",
      "type": "object"
    },
    "AtTimeTrigger": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "at_time",
          "title": "Type",
          "type": "string"
        },
        "run_at": {
          "format": "date-time",
          "title": "Run At",
          "type": "string"
        }
      },
      "required": [
        "type",
        "run_at"
      ],
      "title": "AtTimeTrigger",
      "type": "object"
    },
    "AttendanceMode": {
      "description": "How attendance is verified for a window.\n\n📚 LEARNING NOTE:\nThis determines the QR code behavior:\n- STATIC_QR: President shows a single QR on projector/screen\n- VOLUNTEER: Volunteers show rotating QR codes on their phones",
      "enum": [
        "STATIC_QR",
        "VOLUNTEER"
      ],
      "title": "AttendanceMode",
      "type": "string"
    },
    "CancelScheduledActionAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "cancel_scheduled_action",
          "title": "Type",
          "type": "string"
        },
        "scheduled_action_id": {
          "title": "Scheduled Action Id",
          "type": "string"
        },
        "expected_edit_rev": {
          "minimum": 1,
          "title": "Expected Edit Rev",
          "type": "integer"
        }
      },
      "required": [
        "type",
        "scheduled_action_id",
        "expected_edit_rev"
      ],
      "title": "CancelScheduledActionAction",
      "type": "object"
    },
    "CreateActivityBundleAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "create_activity_bundle",
          "title": "Type",
          "type": "string"
        },
        "title": {
          "maxLength": 255,
          "minLength": 3,
          "title": "Title",
          "type": "string"
        },
        "activity_type": {
          "$ref": "#/$defs/ActivityType"
        },
        "description": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Description"
        },
        "category": {
          "anyOf": [
            {
              "maxLength": 100,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Category"
        },
        "entry_mode": {
          "$ref": "#/$defs/ActivityEntryMode",
          "default": "REGISTERED"
        },
        "registration_mode": {
          "default": "INDIVIDUAL",
          "enum": [
            "INDIVIDUAL",
            "TEAM"
          ],
          "title": "Registration Mode",
          "type": "string"
        },
        "max_participants": {
          "anyOf": [
            {
              "exclusiveMinimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Max Participants"
        },
        "has_waitlist": {
          "default": false,
          "title": "Has Waitlist",
          "type": "boolean"
        },
        "waitlist_max": {
          "anyOf": [
            {
              "exclusiveMinimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Waitlist Max"
        },
        "team_size_min": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Team Size Min"
        },
        "team_size_max": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Team Size Max"
        },
        "max_teams": {
          "anyOf": [
            {
              "exclusiveMinimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Max Teams"
        },
        "max_waitlisted_teams": {
          "anyOf": [
            {
              "exclusiveMinimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Max Waitlisted Teams"
        },
        "team_grace_seconds": {
          "anyOf": [
            {
              "exclusiveMinimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Team Grace Seconds"
        },
        "registration_open": {
          "anyOf": [
            {
              "format": "date-time",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Registration Open"
        },
        "registration_close": {
          "anyOf": [
            {
              "format": "date-time",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Registration Close"
        },
        "priority_departments": {
          "items": {
            "type": "string"
          },
          "title": "Priority Departments",
          "type": "array"
        },
        "priority_academic_levels": {
          "items": {
            "$ref": "#/$defs/AcademicLevel"
          },
          "title": "Priority Academic Levels",
          "type": "array"
        },
        "required_platform_for_competition": {
          "anyOf": [
            {
              "$ref": "#/$defs/PlatformType"
            },
            {
              "type": "null"
            }
          ],
          "default": null
        },
        "requires_approval": {
          "default": false,
          "title": "Requires Approval",
          "type": "boolean"
        },
        "questionnaire_schema": {
          "additionalProperties": true,
          "title": "Questionnaire Schema",
          "type": "object"
        },
        "questionnaire_questions": {
          "anyOf": [
            {
              "items": {
                "$ref": "#/$defs/QuestionnaireQuestion"
              },
              "type": "array"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Questionnaire Questions"
        },
        "reviewer_emails": {
          "items": {
            "type": "string"
          },
          "title": "Reviewer Emails",
          "type": "array"
        },
        "sessions": {
          "items": {
            "$ref": "#/$defs/SessionSpec"
          },
          "maxItems": 20,
          "title": "Sessions",
          "type": "array"
        },
        "create_group": {
          "default": true,
          "title": "Create Group",
          "type": "boolean"
        },
        "cloned_from_activity_id": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Cloned From Activity Id"
        },
        "role_label": {
          "anyOf": [
            {
              "maxLength": 60,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Role Label"
        },
        "publish_children": {
          "default": true,
          "title": "Publish Children",
          "type": "boolean"
        },
        "related_roles": {
          "items": {
            "$ref": "#/$defs/RelatedRoleSpec"
          },
          "maxItems": 8,
          "title": "Related Roles",
          "type": "array"
        },
        "post_publish_notice": {
          "anyOf": [
            {
              "$ref": "#/$defs/LaunchNoticeSpec"
            },
            {
              "type": "null"
            }
          ],
          "default": null
        }
      },
      "required": [
        "type",
        "title",
        "activity_type"
      ],
      "title": "CreateActivityBundleAction",
      "type": "object"
    },
    "CreateAttendanceWindowAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "create_attendance_window",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "session_id": {
          "minimum": 1,
          "title": "Session Id",
          "type": "integer"
        },
        "attendance_mode": {
          "$ref": "#/$defs/AttendanceMode"
        },
        "is_live": {
          "title": "Is Live",
          "type": "boolean"
        },
        "duration_minutes": {
          "anyOf": [
            {
              "maximum": 60,
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Duration Minutes"
        },
        "opens_at": {
          "anyOf": [
            {
              "format": "date-time",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Opens At"
        },
        "closes_at": {
          "anyOf": [
            {
              "format": "date-time",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Closes At"
        }
      },
      "required": [
        "type",
        "activity_id",
        "session_id",
        "attendance_mode",
        "is_live"
      ],
      "title": "CreateAttendanceWindowAction",
      "type": "object"
    },
    "DeactivateAttendanceWindowAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "deactivate_attendance_window",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "window_id": {
          "minimum": 1,
          "title": "Window Id",
          "type": "integer"
        }
      },
      "required": [
        "type",
        "activity_id",
        "window_id"
      ],
      "title": "DeactivateAttendanceWindowAction",
      "type": "object"
    },
    "DeleteSessionAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "delete_session",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "session_id": {
          "minimum": 1,
          "title": "Session Id",
          "type": "integer"
        },
        "expected_version": {
          "maxLength": 64,
          "minLength": 1,
          "title": "Expected Version",
          "type": "string"
        }
      },
      "required": [
        "type",
        "activity_id",
        "session_id",
        "expected_version"
      ],
      "title": "DeleteSessionAction",
      "type": "object"
    },
    "DismissGroupEscalationAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "dismiss_group_escalation",
          "title": "Type",
          "type": "string"
        },
        "group_id": {
          "title": "Group Id",
          "type": "string"
        },
        "escalation_id": {
          "minimum": 1,
          "title": "Escalation Id",
          "type": "integer"
        }
      },
      "required": [
        "type",
        "group_id",
        "escalation_id"
      ],
      "title": "DismissGroupEscalationAction",
      "type": "object"
    },
    "ExtendAttendanceWindowAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "extend_attendance_window",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "window_id": {
          "minimum": 1,
          "title": "Window Id",
          "type": "integer"
        },
        "additional_minutes": {
          "maximum": 120,
          "minimum": 1,
          "title": "Additional Minutes",
          "type": "integer"
        }
      },
      "required": [
        "type",
        "activity_id",
        "window_id",
        "additional_minutes"
      ],
      "title": "ExtendAttendanceWindowAction",
      "type": "object"
    },
    "GrantPowerRequestPayload": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "grant_org_member_powers",
          "title": "Type",
          "type": "string"
        },
        "preset_id": {
          "anyOf": [
            {
              "maxLength": 64,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Preset Id"
        },
        "powers": {
          "anyOf": [
            {
              "items": {
                "type": "string"
              },
              "type": "array"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Powers"
        },
        "expires_at": {
          "anyOf": [
            {
              "format": "date-time",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Expires At"
        }
      },
      "required": [
        "type"
      ],
      "title": "GrantPowerRequestPayload",
      "type": "object"
    },
    "GroupLeaderRequestPayload": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "add_org_group_leader",
          "title": "Type",
          "type": "string"
        },
        "conversation_ids": {
          "items": {
            "type": "string"
          },
          "maxItems": 10,
          "minItems": 1,
          "title": "Conversation Ids",
          "type": "array"
        }
      },
      "required": [
        "type",
        "conversation_ids"
      ],
      "title": "GroupLeaderRequestPayload",
      "type": "object"
    },
    "LaunchNoticeSpec": {
      "additionalProperties": false,
      "properties": {
        "conversation_ids": {
          "items": {
            "type": "string"
          },
          "maxItems": 25,
          "minItems": 1,
          "title": "Conversation Ids",
          "type": "array"
        },
        "title": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Title"
        },
        "text": {
          "maxLength": 2000,
          "minLength": 1,
          "title": "Text",
          "type": "string"
        },
        "save_as_knowledge": {
          "default": false,
          "title": "Save As Knowledge",
          "type": "boolean"
        },
        "knowledge_topic": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Topic"
        },
        "knowledge_statement": {
          "anyOf": [
            {
              "maxLength": 1000,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Statement"
        },
        "include_created_group": {
          "default": false,
          "title": "Include Created Group",
          "type": "boolean"
        }
      },
      "required": [
        "conversation_ids",
        "text"
      ],
      "title": "LaunchNoticeSpec",
      "type": "object"
    },
    "PlatformType": {
      "description": "Supported platforms for competition activities.",
      "enum": [
        "HACKERRANK",
        "LEETCODE",
        "CODEFORCES",
        "CODECHEF",
        "CUSTOM"
      ],
      "title": "PlatformType",
      "type": "string"
    },
    "PostGroupNoticeAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "post_group_notice",
          "title": "Type",
          "type": "string"
        },
        "conversation_ids": {
          "items": {
            "type": "string"
          },
          "maxItems": 25,
          "minItems": 1,
          "title": "Conversation Ids",
          "type": "array"
        },
        "title": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Title"
        },
        "text": {
          "maxLength": 2000,
          "minLength": 1,
          "title": "Text",
          "type": "string"
        },
        "save_as_knowledge": {
          "default": false,
          "title": "Save As Knowledge",
          "type": "boolean"
        },
        "knowledge_topic": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Topic"
        },
        "knowledge_statement": {
          "anyOf": [
            {
              "maxLength": 1000,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Statement"
        },
        "knowledge_activity_id": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Activity Id"
        }
      },
      "required": [
        "type",
        "conversation_ids",
        "text"
      ],
      "title": "PostGroupNoticeAction",
      "type": "object"
    },
    "PostNoticeRequestPayload": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "post_group_notice",
          "title": "Type",
          "type": "string"
        },
        "conversation_ids": {
          "items": {
            "type": "string"
          },
          "maxItems": 10,
          "minItems": 1,
          "title": "Conversation Ids",
          "type": "array"
        },
        "title": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Title"
        },
        "text": {
          "maxLength": 2000,
          "minLength": 1,
          "title": "Text",
          "type": "string"
        },
        "save_as_knowledge": {
          "default": false,
          "title": "Save As Knowledge",
          "type": "boolean"
        },
        "knowledge_topic": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Topic"
        },
        "knowledge_statement": {
          "anyOf": [
            {
              "maxLength": 1000,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Statement"
        },
        "knowledge_activity_id": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Activity Id"
        }
      },
      "required": [
        "type",
        "conversation_ids",
        "text"
      ],
      "title": "PostNoticeRequestPayload",
      "type": "object"
    },
    "PublishActivityAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "publish_activity",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "expected_version": {
          "maxLength": 64,
          "minLength": 1,
          "title": "Expected Version",
          "type": "string"
        },
        "create_group": {
          "default": true,
          "title": "Create Group",
          "type": "boolean"
        },
        "publish_children": {
          "default": false,
          "title": "Publish Children",
          "type": "boolean"
        },
        "post_publish_notice": {
          "anyOf": [
            {
              "$ref": "#/$defs/LaunchNoticeSpec"
            },
            {
              "type": "null"
            }
          ],
          "default": null
        }
      },
      "required": [
        "type",
        "activity_id",
        "expected_version"
      ],
      "title": "PublishActivityAction",
      "type": "object"
    },
    "PublishActivityRequestPayload": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "publish_activity",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "expected_version": {
          "maxLength": 64,
          "minLength": 1,
          "title": "Expected Version",
          "type": "string"
        },
        "create_group": {
          "default": true,
          "title": "Create Group",
          "type": "boolean"
        }
      },
      "required": [
        "type",
        "activity_id",
        "expected_version"
      ],
      "title": "PublishActivityRequestPayload",
      "type": "object"
    },
    "QuestionnaireQuestion": {
      "additionalProperties": false,
      "description": "Strict application questionnaire item aligned with `RegistrationService._validate_questionnaire_answers`.",
      "properties": {
        "id": {
          "maxLength": 64,
          "minLength": 1,
          "title": "Id",
          "type": "string"
        },
        "type": {
          "enum": [
            "text",
            "single_choice",
            "multiple_choice",
            "boolean",
            "url",
            "number"
          ],
          "title": "Type",
          "type": "string"
        },
        "label": {
          "maxLength": 500,
          "minLength": 1,
          "title": "Label",
          "type": "string"
        },
        "required": {
          "default": true,
          "title": "Required",
          "type": "boolean"
        },
        "max_length": {
          "anyOf": [
            {
              "maximum": 5000,
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Max Length"
        },
        "options": {
          "anyOf": [
            {
              "items": {
                "type": "string"
              },
              "type": "array"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Options"
        },
        "min": {
          "anyOf": [
            {
              "type": "integer"
            },
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Min"
        },
        "max": {
          "anyOf": [
            {
              "type": "integer"
            },
            {
              "type": "number"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Max"
        }
      },
      "required": [
        "id",
        "type",
        "label"
      ],
      "title": "QuestionnaireQuestion",
      "type": "object"
    },
    "RelatedRoleSpec": {
      "additionalProperties": false,
      "properties": {
        "role_label": {
          "maxLength": 60,
          "minLength": 1,
          "title": "Role Label",
          "type": "string"
        },
        "title": {
          "anyOf": [
            {
              "maxLength": 255,
              "minLength": 3,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Title"
        },
        "description": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Description"
        },
        "entry_mode": {
          "$ref": "#/$defs/ActivityEntryMode",
          "default": "REGISTERED"
        },
        "registration_mode": {
          "default": "INDIVIDUAL",
          "enum": [
            "INDIVIDUAL",
            "TEAM"
          ],
          "title": "Registration Mode",
          "type": "string"
        },
        "max_participants": {
          "anyOf": [
            {
              "exclusiveMinimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Max Participants"
        },
        "has_waitlist": {
          "default": false,
          "title": "Has Waitlist",
          "type": "boolean"
        },
        "waitlist_max": {
          "anyOf": [
            {
              "exclusiveMinimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Waitlist Max"
        },
        "team_size_min": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Team Size Min"
        },
        "team_size_max": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Team Size Max"
        },
        "max_teams": {
          "anyOf": [
            {
              "exclusiveMinimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Max Teams"
        },
        "max_waitlisted_teams": {
          "anyOf": [
            {
              "exclusiveMinimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Max Waitlisted Teams"
        },
        "team_grace_seconds": {
          "anyOf": [
            {
              "exclusiveMinimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Team Grace Seconds"
        },
        "registration_open": {
          "anyOf": [
            {
              "format": "date-time",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Registration Open"
        },
        "registration_close": {
          "anyOf": [
            {
              "format": "date-time",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Registration Close"
        },
        "priority_departments": {
          "items": {
            "type": "string"
          },
          "title": "Priority Departments",
          "type": "array"
        },
        "priority_academic_levels": {
          "items": {
            "$ref": "#/$defs/AcademicLevel"
          },
          "title": "Priority Academic Levels",
          "type": "array"
        },
        "required_platform_for_competition": {
          "anyOf": [
            {
              "$ref": "#/$defs/PlatformType"
            },
            {
              "type": "null"
            }
          ],
          "default": null
        },
        "requires_approval": {
          "default": false,
          "title": "Requires Approval",
          "type": "boolean"
        },
        "questionnaire_schema": {
          "additionalProperties": true,
          "title": "Questionnaire Schema",
          "type": "object"
        },
        "questionnaire_questions": {
          "anyOf": [
            {
              "items": {
                "$ref": "#/$defs/QuestionnaireQuestion"
              },
              "type": "array"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Questionnaire Questions"
        },
        "reviewer_emails": {
          "items": {
            "type": "string"
          },
          "title": "Reviewer Emails",
          "type": "array"
        },
        "eligible_session_numbers": {
          "anyOf": [
            {
              "items": {
                "type": "integer"
              },
              "type": "array"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Eligible Session Numbers"
        }
      },
      "required": [
        "role_label"
      ],
      "title": "RelatedRoleSpec",
      "type": "object"
    },
    "RelativeToEventTrigger": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "relative_to_event",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "session_id": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Session Id"
        },
        "anchor": {
          "enum": [
            "activity_start",
            "activity_end",
            "session_start",
            "session_end",
            "registration_open",
            "registration_close"
          ],
          "title": "Anchor",
          "type": "string"
        },
        "offset_minutes": {
          "maximum": 43200,
          "minimum": -43200,
          "title": "Offset Minutes",
          "type": "integer"
        },
        "expected_resolved_run_at": {
          "format": "date-time",
          "title": "Expected Resolved Run At",
          "type": "string"
        }
      },
      "required": [
        "type",
        "activity_id",
        "anchor",
        "offset_minutes",
        "expected_resolved_run_at"
      ],
      "title": "RelativeToEventTrigger",
      "type": "object"
    },
    "RemoveGroupKnowledgeAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "remove_group_knowledge",
          "title": "Type",
          "type": "string"
        },
        "group_id": {
          "title": "Group Id",
          "type": "string"
        },
        "item_id": {
          "minimum": 1,
          "title": "Item Id",
          "type": "integer"
        }
      },
      "required": [
        "type",
        "group_id",
        "item_id"
      ],
      "title": "RemoveGroupKnowledgeAction",
      "type": "object"
    },
    "RemoveOrgMemberAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "remove_org_member",
          "title": "Type",
          "type": "string"
        },
        "student_id": {
          "minimum": 1,
          "title": "Student Id",
          "type": "integer"
        }
      },
      "required": [
        "type",
        "student_id"
      ],
      "title": "RemoveOrgMemberAction",
      "type": "object"
    },
    "RemoveSessionVolunteerAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "remove_session_volunteer",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "session_id": {
          "minimum": 1,
          "title": "Session Id",
          "type": "integer"
        },
        "student_id": {
          "minimum": 1,
          "title": "Student Id",
          "type": "integer"
        }
      },
      "required": [
        "type",
        "activity_id",
        "session_id",
        "student_id"
      ],
      "title": "RemoveSessionVolunteerAction",
      "type": "object"
    },
    "RescheduleScheduledActionAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "reschedule_scheduled_action",
          "title": "Type",
          "type": "string"
        },
        "scheduled_action_id": {
          "title": "Scheduled Action Id",
          "type": "string"
        },
        "expected_edit_rev": {
          "minimum": 1,
          "title": "Expected Edit Rev",
          "type": "integer"
        },
        "trigger": {
          "anyOf": [
            {
              "discriminator": {
                "mapping": {
                  "at_time": "#/$defs/AtTimeTrigger",
                  "relative_to_event": "#/$defs/RelativeToEventTrigger"
                },
                "propertyName": "type"
              },
              "oneOf": [
                {
                  "$ref": "#/$defs/AtTimeTrigger"
                },
                {
                  "$ref": "#/$defs/RelativeToEventTrigger"
                }
              ]
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Trigger"
        },
        "delay_minutes": {
          "anyOf": [
            {
              "maximum": 10080,
              "minimum": 0,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Delay Minutes"
        },
        "updated_notice_title": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Updated Notice Title"
        },
        "updated_notice_text": {
          "anyOf": [
            {
              "maxLength": 2000,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Updated Notice Text"
        }
      },
      "required": [
        "type",
        "scheduled_action_id",
        "expected_edit_rev"
      ],
      "title": "RescheduleScheduledActionAction",
      "type": "object"
    },
    "ResolveGroupConflictAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "resolve_group_conflict",
          "title": "Type",
          "type": "string"
        },
        "group_id": {
          "title": "Group Id",
          "type": "string"
        },
        "conflict_id": {
          "minimum": 1,
          "title": "Conflict Id",
          "type": "integer"
        },
        "resolution_action": {
          "enum": [
            "choose_item",
            "confirm_core"
          ],
          "title": "Resolution Action",
          "type": "string"
        },
        "winning_item_id": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Winning Item Id"
        },
        "post_clarification_to_group": {
          "default": false,
          "title": "Post Clarification To Group",
          "type": "boolean"
        },
        "clarification_text": {
          "anyOf": [
            {
              "maxLength": 2000,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Clarification Text"
        }
      },
      "required": [
        "type",
        "group_id",
        "conflict_id",
        "resolution_action"
      ],
      "title": "ResolveGroupConflictAction",
      "type": "object"
    },
    "ResumeScheduledActionAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "resume_scheduled_action",
          "title": "Type",
          "type": "string"
        },
        "scheduled_action_id": {
          "title": "Scheduled Action Id",
          "type": "string"
        },
        "expected_edit_rev": {
          "minimum": 1,
          "title": "Expected Edit Rev",
          "type": "integer"
        },
        "trigger": {
          "anyOf": [
            {
              "discriminator": {
                "mapping": {
                  "at_time": "#/$defs/AtTimeTrigger",
                  "relative_to_event": "#/$defs/RelativeToEventTrigger"
                },
                "propertyName": "type"
              },
              "oneOf": [
                {
                  "$ref": "#/$defs/AtTimeTrigger"
                },
                {
                  "$ref": "#/$defs/RelativeToEventTrigger"
                }
              ]
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Trigger"
        },
        "updated_notice_title": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Updated Notice Title"
        },
        "updated_notice_text": {
          "anyOf": [
            {
              "maxLength": 2000,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Updated Notice Text"
        }
      },
      "required": [
        "type",
        "scheduled_action_id",
        "expected_edit_rev"
      ],
      "title": "ResumeScheduledActionAction",
      "type": "object"
    },
    "RevokeActingPresidentAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "revoke_acting_president",
          "title": "Type",
          "type": "string"
        },
        "student_id": {
          "minimum": 1,
          "title": "Student Id",
          "type": "integer"
        }
      },
      "required": [
        "type",
        "student_id"
      ],
      "title": "RevokeActingPresidentAction",
      "type": "object"
    },
    "SchedulablePostGroupNoticeAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "post_group_notice",
          "title": "Type",
          "type": "string"
        },
        "conversation_ids": {
          "items": {
            "type": "string"
          },
          "maxItems": 10,
          "title": "Conversation Ids",
          "type": "array"
        },
        "title": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Title"
        },
        "text": {
          "maxLength": 2000,
          "minLength": 1,
          "title": "Text",
          "type": "string"
        },
        "save_as_knowledge": {
          "default": false,
          "title": "Save As Knowledge",
          "type": "boolean"
        },
        "knowledge_topic": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Topic"
        },
        "knowledge_statement": {
          "anyOf": [
            {
              "maxLength": 1000,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Statement"
        },
        "knowledge_activity_id": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Activity Id"
        },
        "linked_activity_id": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Linked Activity Id"
        },
        "expected_facts_version": {
          "anyOf": [
            {
              "maxLength": 64,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Expected Facts Version"
        },
        "include_parent_created_group": {
          "default": false,
          "title": "Include Parent Created Group",
          "type": "boolean"
        }
      },
      "required": [
        "type",
        "text"
      ],
      "title": "SchedulablePostGroupNoticeAction",
      "type": "object"
    },
    "SchedulablePostNoticeRequestPayload": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "post_group_notice",
          "title": "Type",
          "type": "string"
        },
        "conversation_ids": {
          "items": {
            "type": "string"
          },
          "maxItems": 10,
          "minItems": 1,
          "title": "Conversation Ids",
          "type": "array"
        },
        "title": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Title"
        },
        "text": {
          "maxLength": 2000,
          "minLength": 1,
          "title": "Text",
          "type": "string"
        },
        "save_as_knowledge": {
          "default": false,
          "title": "Save As Knowledge",
          "type": "boolean"
        },
        "knowledge_topic": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Topic"
        },
        "knowledge_statement": {
          "anyOf": [
            {
              "maxLength": 1000,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Statement"
        },
        "knowledge_activity_id": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Knowledge Activity Id"
        },
        "linked_activity_id": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Linked Activity Id"
        },
        "expected_facts_version": {
          "anyOf": [
            {
              "maxLength": 64,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Expected Facts Version"
        }
      },
      "required": [
        "type",
        "conversation_ids",
        "text"
      ],
      "title": "SchedulablePostNoticeRequestPayload",
      "type": "object"
    },
    "ScheduleActionAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "schedule_action",
          "title": "Type",
          "type": "string"
        },
        "step_ref": {
          "anyOf": [
            {
              "pattern": "^[a-z0-9_-]{1,32}$",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Step Ref"
        },
        "title": {
          "maxLength": 160,
          "minLength": 1,
          "title": "Title",
          "type": "string"
        },
        "trigger": {
          "discriminator": {
            "mapping": {
              "after_schedule": "#/$defs/AfterScheduleTrigger",
              "at_time": "#/$defs/AtTimeTrigger",
              "relative_to_event": "#/$defs/RelativeToEventTrigger"
            },
            "propertyName": "type"
          },
          "oneOf": [
            {
              "$ref": "#/$defs/AtTimeTrigger"
            },
            {
              "$ref": "#/$defs/RelativeToEventTrigger"
            },
            {
              "$ref": "#/$defs/AfterScheduleTrigger"
            }
          ],
          "title": "Trigger"
        },
        "action": {
          "discriminator": {
            "mapping": {
              "activate_attendance_window": "#/$defs/ActivateAttendanceWindowAction",
              "add_group_knowledge": "#/$defs/AddGroupKnowledgeAction",
              "add_session": "#/$defs/AddSessionAction",
              "assign_session_volunteers": "#/$defs/AssignSessionVolunteersAction",
              "create_attendance_window": "#/$defs/CreateAttendanceWindowAction",
              "deactivate_attendance_window": "#/$defs/DeactivateAttendanceWindowAction",
              "extend_attendance_window": "#/$defs/ExtendAttendanceWindowAction",
              "post_group_notice": "#/$defs/SchedulablePostGroupNoticeAction",
              "publish_activity": "#/$defs/PublishActivityAction",
              "remove_group_knowledge": "#/$defs/RemoveGroupKnowledgeAction",
              "remove_session_volunteer": "#/$defs/RemoveSessionVolunteerAction",
              "update_activity": "#/$defs/UpdateActivityAction",
              "update_group_knowledge": "#/$defs/UpdateGroupKnowledgeAction",
              "update_session": "#/$defs/UpdateSessionAction"
            },
            "propertyName": "type"
          },
          "oneOf": [
            {
              "$ref": "#/$defs/SchedulablePostGroupNoticeAction"
            },
            {
              "$ref": "#/$defs/PublishActivityAction"
            },
            {
              "$ref": "#/$defs/UpdateActivityAction"
            },
            {
              "$ref": "#/$defs/AddSessionAction"
            },
            {
              "$ref": "#/$defs/UpdateSessionAction"
            },
            {
              "$ref": "#/$defs/CreateAttendanceWindowAction"
            },
            {
              "$ref": "#/$defs/ExtendAttendanceWindowAction"
            },
            {
              "$ref": "#/$defs/ActivateAttendanceWindowAction"
            },
            {
              "$ref": "#/$defs/DeactivateAttendanceWindowAction"
            },
            {
              "$ref": "#/$defs/AssignSessionVolunteersAction"
            },
            {
              "$ref": "#/$defs/RemoveSessionVolunteerAction"
            },
            {
              "$ref": "#/$defs/AddGroupKnowledgeAction"
            },
            {
              "$ref": "#/$defs/UpdateGroupKnowledgeAction"
            },
            {
              "$ref": "#/$defs/RemoveGroupKnowledgeAction"
            }
          ],
          "title": "Action"
        },
        "stale_policy": {
          "anyOf": [
            {
              "enum": [
                "pause_on_change",
                "auto_shift_only"
              ],
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Stale Policy"
        }
      },
      "required": [
        "type",
        "title",
        "trigger",
        "action"
      ],
      "title": "ScheduleActionAction",
      "type": "object"
    },
    "ScheduleActionRequestPayload": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "schedule_action",
          "title": "Type",
          "type": "string"
        },
        "title": {
          "maxLength": 160,
          "minLength": 1,
          "title": "Title",
          "type": "string"
        },
        "trigger": {
          "discriminator": {
            "mapping": {
              "at_time": "#/$defs/AtTimeTrigger",
              "relative_to_event": "#/$defs/RelativeToEventTrigger"
            },
            "propertyName": "type"
          },
          "oneOf": [
            {
              "$ref": "#/$defs/AtTimeTrigger"
            },
            {
              "$ref": "#/$defs/RelativeToEventTrigger"
            }
          ],
          "title": "Trigger"
        },
        "action": {
          "discriminator": {
            "mapping": {
              "post_group_notice": "#/$defs/SchedulablePostNoticeRequestPayload",
              "publish_activity": "#/$defs/PublishActivityRequestPayload"
            },
            "propertyName": "type"
          },
          "oneOf": [
            {
              "$ref": "#/$defs/PublishActivityRequestPayload"
            },
            {
              "$ref": "#/$defs/SchedulablePostNoticeRequestPayload"
            }
          ],
          "title": "Action"
        }
      },
      "required": [
        "type",
        "title",
        "trigger",
        "action"
      ],
      "title": "ScheduleActionRequestPayload",
      "type": "object"
    },
    "SessionSpec": {
      "additionalProperties": false,
      "description": "Canonical session specification for V2 activity creation and session edits.",
      "properties": {
        "session_date": {
          "format": "date",
          "title": "Session Date",
          "type": "string"
        },
        "start_time": {
          "format": "date-time",
          "title": "Start Time",
          "type": "string"
        },
        "end_time": {
          "format": "date-time",
          "title": "End Time",
          "type": "string"
        },
        "location": {
          "anyOf": [
            {
              "maxLength": 500,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Location"
        }
      },
      "required": [
        "session_date",
        "start_time",
        "end_time"
      ],
      "title": "SessionSpec",
      "type": "object"
    },
    "SubmitPresidentRequestAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "submit_president_request",
          "title": "Type",
          "type": "string"
        },
        "reason": {
          "maxLength": 500,
          "minLength": 1,
          "title": "Reason",
          "type": "string"
        },
        "requested_action": {
          "discriminator": {
            "mapping": {
              "add_org_group_leader": "#/$defs/GroupLeaderRequestPayload",
              "grant_org_member_powers": "#/$defs/GrantPowerRequestPayload",
              "post_group_notice": "#/$defs/PostNoticeRequestPayload",
              "publish_activity": "#/$defs/PublishActivityRequestPayload",
              "schedule_action": "#/$defs/ScheduleActionRequestPayload"
            },
            "propertyName": "type"
          },
          "oneOf": [
            {
              "$ref": "#/$defs/PublishActivityRequestPayload"
            },
            {
              "$ref": "#/$defs/GrantPowerRequestPayload"
            },
            {
              "$ref": "#/$defs/GroupLeaderRequestPayload"
            },
            {
              "$ref": "#/$defs/PostNoticeRequestPayload"
            },
            {
              "$ref": "#/$defs/ScheduleActionRequestPayload"
            }
          ],
          "title": "Requested Action"
        }
      },
      "required": [
        "type",
        "reason",
        "requested_action"
      ],
      "title": "SubmitPresidentRequestAction",
      "type": "object"
    },
    "UpdateActivityAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "update_activity",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "expected_version": {
          "maxLength": 64,
          "minLength": 1,
          "title": "Expected Version",
          "type": "string"
        },
        "patch": {
          "$ref": "#/$defs/ActivityUpdateRequest"
        }
      },
      "required": [
        "type",
        "activity_id",
        "expected_version",
        "patch"
      ],
      "title": "UpdateActivityAction",
      "type": "object"
    },
    "UpdateGroupKnowledgeAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "update_group_knowledge",
          "title": "Type",
          "type": "string"
        },
        "group_id": {
          "title": "Group Id",
          "type": "string"
        },
        "item_id": {
          "minimum": 1,
          "title": "Item Id",
          "type": "integer"
        },
        "topic": {
          "anyOf": [
            {
              "maxLength": 120,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Topic"
        },
        "statement": {
          "anyOf": [
            {
              "maxLength": 1000,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Statement"
        },
        "status": {
          "anyOf": [
            {
              "enum": [
                "answer",
                "pending"
              ],
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Status"
        },
        "activity_id": {
          "anyOf": [
            {
              "minimum": 1,
              "type": "integer"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Activity Id"
        }
      },
      "required": [
        "type",
        "group_id",
        "item_id"
      ],
      "title": "UpdateGroupKnowledgeAction",
      "type": "object"
    },
    "UpdateOrgMemberPowersAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "update_org_member_powers",
          "title": "Type",
          "type": "string"
        },
        "student_id": {
          "minimum": 1,
          "title": "Student Id",
          "type": "integer"
        },
        "mode": {
          "default": "replace",
          "enum": [
            "replace",
            "add",
            "revoke"
          ],
          "title": "Mode",
          "type": "string"
        },
        "preset_id": {
          "anyOf": [
            {
              "maxLength": 64,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Preset Id"
        },
        "powers": {
          "anyOf": [
            {
              "items": {
                "type": "string"
              },
              "type": "array"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Powers"
        },
        "expires_at": {
          "anyOf": [
            {
              "format": "date-time",
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "default": null,
          "title": "Expires At"
        }
      },
      "required": [
        "type",
        "student_id"
      ],
      "title": "UpdateOrgMemberPowersAction",
      "type": "object"
    },
    "UpdateOrgMemberTitleAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "update_org_member_title",
          "title": "Type",
          "type": "string"
        },
        "student_id": {
          "minimum": 1,
          "title": "Student Id",
          "type": "integer"
        },
        "display_title": {
          "anyOf": [
            {
              "maxLength": 64,
              "type": "string"
            },
            {
              "type": "null"
            }
          ],
          "title": "Display Title"
        }
      },
      "required": [
        "type",
        "student_id",
        "display_title"
      ],
      "title": "UpdateOrgMemberTitleAction",
      "type": "object"
    },
    "UpdateSessionAction": {
      "additionalProperties": false,
      "properties": {
        "type": {
          "const": "update_session",
          "title": "Type",
          "type": "string"
        },
        "activity_id": {
          "minimum": 1,
          "title": "Activity Id",
          "type": "integer"
        },
        "session_id": {
          "minimum": 1,
          "title": "Session Id",
          "type": "integer"
        },
        "expected_version": {
          "maxLength": 64,
          "minLength": 1,
          "title": "Expected Version",
          "type": "string"
        },
        "session": {
          "$ref": "#/$defs/SessionSpec"
        }
      },
      "required": [
        "type",
        "activity_id",
        "session_id",
        "expected_version",
        "session"
      ],
      "title": "UpdateSessionAction",
      "type": "object"
    }
  }
};
