export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      accounts: {
        Row: {
          created_at: string
          email: string
          name: string
          password_hash: string
          role: string
          session_generation: number
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          name: string
          password_hash: string
          role?: string
          session_generation?: number
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          name?: string
          password_hash?: string
          role?: string
          session_generation?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      announcements: {
        Row: {
          active_until: string | null
          body: string
          created_at: string
          created_by: string
          id: string
          kind: string
        }
        Insert: {
          active_until?: string | null
          body: string
          created_at?: string
          created_by: string
          id?: string
          kind?: string
        }
        Update: {
          active_until?: string | null
          body?: string
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          updated_by: string
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string
          value?: Json
        }
        Relationships: []
      }
      asb_messages: {
        Row: {
          author: string
          body: string
          channel: string
          created_at: string
          id: string
        }
        Insert: {
          author: string
          body: string
          channel: string
          created_at?: string
          id?: string
        }
        Update: {
          author?: string
          body?: string
          channel?: string
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      asb_table_members: {
        Row: {
          created_at: string
          student_email: string
          table_id: string
        }
        Insert: {
          created_at?: string
          student_email: string
          table_id: string
        }
        Update: {
          created_at?: string
          student_email?: string
          table_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "asb_table_members_student_email_fkey"
            columns: ["student_email"]
            isOneToOne: true
            referencedRelation: "roster"
            referencedColumns: ["email"]
          },
          {
            foreignKeyName: "asb_table_members_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "asb_tables"
            referencedColumns: ["id"]
          },
        ]
      }
      asb_tables: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      asb_tasks: {
        Row: {
          assignee: string | null
          created_at: string
          created_by: string
          event: string | null
          id: string
          stage: string
          title: string
        }
        Insert: {
          assignee?: string | null
          created_at?: string
          created_by: string
          event?: string | null
          id?: string
          stage?: string
          title: string
        }
        Update: {
          assignee?: string | null
          created_at?: string
          created_by?: string
          event?: string | null
          id?: string
          stage?: string
          title?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          actor: string
          after: Json | null
          at: string
          before: Json | null
          detail: string
          entity: string
          entity_id: string
          id: string
          source: string
        }
        Insert: {
          action: string
          actor: string
          after?: Json | null
          at?: string
          before?: Json | null
          detail: string
          entity: string
          entity_id: string
          id?: string
          source?: string
        }
        Update: {
          action?: string
          actor?: string
          after?: Json | null
          at?: string
          before?: Json | null
          detail?: string
          entity?: string
          entity_id?: string
          id?: string
          source?: string
        }
        Relationships: []
      }
      calendar_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          revoked_at: string | null
          token_hash: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          revoked_at?: string | null
          token_hash: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          revoked_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_tokens_email_fkey"
            columns: ["email"]
            isOneToOne: false
            referencedRelation: "roster"
            referencedColumns: ["email"]
          },
        ]
      }
      club_submissions: {
        Row: {
          advisor1: string
          advisor2: string | null
          category: string
          club_email: string | null
          club_name: string
          created_at: string
          id: string
          meeting_location: string
          meeting_schedule: string
          president_email: string
          president_name: string
          president_phone: string
          review_status: string
          reviewed_at: string | null
          reviewed_by: string | null
          school_year: string
          social_handle: string | null
          submitted_by: string
        }
        Insert: {
          advisor1: string
          advisor2?: string | null
          category?: string
          club_email?: string | null
          club_name: string
          created_at?: string
          id?: string
          meeting_location: string
          meeting_schedule: string
          president_email: string
          president_name: string
          president_phone: string
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          school_year: string
          social_handle?: string | null
          submitted_by: string
        }
        Update: {
          advisor1?: string
          advisor2?: string | null
          category?: string
          club_email?: string | null
          club_name?: string
          created_at?: string
          id?: string
          meeting_location?: string
          meeting_schedule?: string
          president_email?: string
          president_name?: string
          president_phone?: string
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          school_year?: string
          social_handle?: string | null
          submitted_by?: string
        }
        Relationships: []
      }
      crew_members: {
        Row: {
          added_at: string
          added_by: string
          crew_id: string
          student_email: string
        }
        Insert: {
          added_at?: string
          added_by: string
          crew_id: string
          student_email: string
        }
        Update: {
          added_at?: string
          added_by?: string
          crew_id?: string
          student_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "crew_members_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_members_student_email_fkey"
            columns: ["student_email"]
            isOneToOne: false
            referencedRelation: "roster"
            referencedColumns: ["email"]
          },
        ]
      }
      crew_practices: {
        Row: {
          created_at: string
          created_by: string
          crew_id: string
          id: string
          series_id: string
        }
        Insert: {
          created_at?: string
          created_by: string
          crew_id: string
          id?: string
          series_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          crew_id?: string
          id?: string
          series_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crew_practices_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_practices_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: true
            referencedRelation: "opportunity_series"
            referencedColumns: ["id"]
          },
        ]
      }
      crews: {
        Row: {
          archived_at: string | null
          class_year: number | null
          club_name: string | null
          created_at: string
          created_by: string
          event_id: string
          id: string
          kind: string
          name: string
        }
        Insert: {
          archived_at?: string | null
          class_year?: number | null
          club_name?: string | null
          created_at?: string
          created_by: string
          event_id: string
          id?: string
          kind: string
          name: string
        }
        Update: {
          archived_at?: string | null
          class_year?: number | null
          club_name?: string | null
          created_at?: string
          created_by?: string
          event_id?: string
          id?: string
          kind?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "crews_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "opportunity_events"
            referencedColumns: ["id"]
          },
        ]
      }
      hours_batches: {
        Row: {
          actor: string
          created_at: string
          entry_count: number
          id: string
          kind: string
          note: string | null
          undone_at: string | null
          undone_by: string | null
        }
        Insert: {
          actor: string
          created_at?: string
          entry_count?: number
          id?: string
          kind: string
          note?: string | null
          undone_at?: string | null
          undone_by?: string | null
        }
        Update: {
          actor?: string
          created_at?: string
          entry_count?: number
          id?: string
          kind?: string
          note?: string | null
          undone_at?: string | null
          undone_by?: string | null
        }
        Relationships: []
      }
      hours_entries: {
        Row: {
          batch_id: string | null
          created_at: string
          created_by: string
          historical: boolean
          historical_import_key: string | null
          hours: number
          id: string
          note: string | null
          opportunity_id: string | null
          opportunity_title: string | null
          request_id: string | null
          signup_id: string | null
          source: string
          student_email: string
          student_name: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          created_by: string
          historical?: boolean
          historical_import_key?: string | null
          hours: number
          id?: string
          note?: string | null
          opportunity_id?: string | null
          opportunity_title?: string | null
          request_id?: string | null
          signup_id?: string | null
          source: string
          student_email: string
          student_name: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          created_by?: string
          historical?: boolean
          historical_import_key?: string | null
          hours?: number
          id?: string
          note?: string | null
          opportunity_id?: string | null
          opportunity_title?: string | null
          request_id?: string | null
          signup_id?: string | null
          source?: string
          student_email?: string
          student_name?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hours_entries_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "hours_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hours_entries_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hours_entries_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "hours_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hours_entries_signup_id_fkey"
            columns: ["signup_id"]
            isOneToOne: false
            referencedRelation: "signups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hours_entries_student_email_roster_fkey"
            columns: ["student_email"]
            isOneToOne: false
            referencedRelation: "roster"
            referencedColumns: ["email"]
          },
        ]
      }
      hours_requests: {
        Row: {
          created_at: string
          hours: number
          id: string
          justification: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          student_email: string
          student_name: string
          voucher_note: string | null
        }
        Insert: {
          created_at?: string
          hours: number
          id?: string
          justification: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          student_email: string
          student_name: string
          voucher_note?: string | null
        }
        Update: {
          created_at?: string
          hours?: number
          id?: string
          justification?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          student_email?: string
          student_name?: string
          voucher_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hours_requests_student_email_roster_fkey"
            columns: ["student_email"]
            isOneToOne: false
            referencedRelation: "roster"
            referencedColumns: ["email"]
          },
        ]
      }
      lta_records: {
        Row: {
          id: string
          marked_at: string
          marked_by: string
          status: string
          table_id: string
          week_start: string
        }
        Insert: {
          id?: string
          marked_at?: string
          marked_by: string
          status?: string
          table_id: string
          week_start: string
        }
        Update: {
          id?: string
          marked_at?: string
          marked_by?: string
          status?: string
          table_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "lta_records_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "asb_tables"
            referencedColumns: ["id"]
          },
        ]
      }
      lta_rota: {
        Row: {
          created_at: string
          table_id: string
          week_start: string
        }
        Insert: {
          created_at?: string
          table_id: string
          week_start: string
        }
        Update: {
          created_at?: string
          table_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "lta_rota_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "asb_tables"
            referencedColumns: ["id"]
          },
        ]
      }
      lta_skip_dates: {
        Row: {
          day: string
          marked_at: string
          marked_by: string
          reason: string | null
        }
        Insert: {
          day: string
          marked_at?: string
          marked_by: string
          reason?: string | null
        }
        Update: {
          day?: string
          marked_at?: string
          marked_by?: string
          reason?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          kind: string
          read_at: string | null
          student_email: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          kind: string
          read_at?: string | null
          student_email: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          kind?: string
          read_at?: string | null
          student_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_student_email_fkey"
            columns: ["student_email"]
            isOneToOne: false
            referencedRelation: "roster"
            referencedColumns: ["email"]
          },
        ]
      }
      opportunities: {
        Row: {
          archived_at: string | null
          bonus_hours: number
          capacity: number
          category: string
          color: string
          confirmed_count: number
          created_at: string
          created_by: string
          description: string
          details: string
          eligible_grades: number[] | null
          ends_at: string
          event_id: string
          hours_value: number
          id: string
          image_url: string | null
          location: string
          publish_at: string | null
          series_id: string | null
          shift_range: unknown
          starts_at: string
          status: string
          title: string
        }
        Insert: {
          archived_at?: string | null
          bonus_hours?: number
          capacity: number
          category?: string
          color?: string
          confirmed_count?: number
          created_at?: string
          created_by: string
          description?: string
          details?: string
          eligible_grades?: number[] | null
          ends_at: string
          event_id: string
          hours_value?: number
          id?: string
          image_url?: string | null
          location?: string
          publish_at?: string | null
          series_id?: string | null
          shift_range?: unknown
          starts_at: string
          status?: string
          title: string
        }
        Update: {
          archived_at?: string | null
          bonus_hours?: number
          capacity?: number
          category?: string
          color?: string
          confirmed_count?: number
          created_at?: string
          created_by?: string
          description?: string
          details?: string
          eligible_grades?: number[] | null
          ends_at?: string
          event_id?: string
          hours_value?: number
          id?: string
          image_url?: string | null
          location?: string
          publish_at?: string | null
          series_id?: string | null
          shift_range?: unknown
          starts_at?: string
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunities_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "opportunity_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunities_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: false
            referencedRelation: "opportunity_series"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunity_events: {
        Row: {
          archived_at: string | null
          category: string
          color: string
          created_at: string
          created_by: string
          default_location: string
          id: string
          name: string
          requires_slip: boolean
          welcome_message: string
        }
        Insert: {
          archived_at?: string | null
          category?: string
          color?: string
          created_at?: string
          created_by: string
          default_location?: string
          id?: string
          name: string
          requires_slip?: boolean
          welcome_message?: string
        }
        Update: {
          archived_at?: string | null
          category?: string
          color?: string
          created_at?: string
          created_by?: string
          default_location?: string
          id?: string
          name?: string
          requires_slip?: boolean
          welcome_message?: string
        }
        Relationships: []
      }
      opportunity_series: {
        Row: {
          bonus_hours: number
          capacity: number
          created_at: string
          created_by: string
          description: string
          details: string
          duration_minutes: number
          event_id: string
          hours_value: number
          id: string
          location: string
          schedule: Json
          start_time: string
          title: string
        }
        Insert: {
          bonus_hours?: number
          capacity?: number
          created_at?: string
          created_by: string
          description?: string
          details?: string
          duration_minutes?: number
          event_id: string
          hours_value?: number
          id?: string
          location?: string
          schedule: Json
          start_time: string
          title: string
        }
        Update: {
          bonus_hours?: number
          capacity?: number
          created_at?: string
          created_by?: string
          description?: string
          details?: string
          duration_minutes?: number
          event_id?: string
          hours_value?: number
          id?: string
          location?: string
          schedule?: Json
          start_time?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_series_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "opportunity_events"
            referencedColumns: ["id"]
          },
        ]
      }
      paperwork_items: {
        Row: {
          created_at: string
          created_by: string
          id: string
          state: string
          title: string
          type: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          state?: string
          title: string
          type: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          state?: string
          title?: string
          type?: string
        }
        Relationships: []
      }
      reset_codes: {
        Row: {
          attempts: number
          code_hash: string
          email: string
          expires_at: string
          id: string
          issued_at: string
          issued_by: string
          revoked_at: string | null
          used_at: string | null
        }
        Insert: {
          attempts?: number
          code_hash: string
          email: string
          expires_at: string
          id?: string
          issued_at?: string
          issued_by: string
          revoked_at?: string | null
          used_at?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          email?: string
          expires_at?: string
          id?: string
          issued_at?: string
          issued_by?: string
          revoked_at?: string | null
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reset_codes_email_fkey"
            columns: ["email"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["email"]
          },
        ]
      }
      roster: {
        Row: {
          active: boolean
          created_at: string
          display_name: string | null
          email: string
          first_name: string
          grade_level: number | null
          import_batch: string | null
          last_name: string
          last_seen_at: string | null
          preferred_name: string | null
          slip_school_year: string | null
          source: string
          student_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          display_name?: string | null
          email: string
          first_name: string
          grade_level?: number | null
          import_batch?: string | null
          last_name: string
          last_seen_at?: string | null
          preferred_name?: string | null
          slip_school_year?: string | null
          source?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          display_name?: string | null
          email?: string
          first_name?: string
          grade_level?: number | null
          import_batch?: string | null
          last_name?: string
          last_seen_at?: string | null
          preferred_name?: string | null
          slip_school_year?: string | null
          source?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "roster_import_batch_fkey"
            columns: ["import_batch"]
            isOneToOne: false
            referencedRelation: "roster_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      roster_imports: {
        Row: {
          actor: string | null
          counts: Json
          created_at: string
          file_name: string | null
          id: string
        }
        Insert: {
          actor?: string | null
          counts?: Json
          created_at?: string
          file_name?: string | null
          id?: string
        }
        Update: {
          actor?: string | null
          counts?: Json
          created_at?: string
          file_name?: string | null
          id?: string
        }
        Relationships: []
      }
      school_days: {
        Row: {
          day: string
          day_type: string
          note: string | null
          school_year: string
          source: string
        }
        Insert: {
          day: string
          day_type: string
          note?: string | null
          school_year: string
          source?: string
        }
        Update: {
          day?: string
          day_type?: string
          note?: string | null
          school_year?: string
          source?: string
        }
        Relationships: []
      }
      signups: {
        Row: {
          attended: boolean | null
          cancelled_at: string | null
          checkin_device: string | null
          client_request_id: string | null
          created_at: string
          id: string
          opportunity_id: string
          overlap_exempt: boolean
          promoted_at: string | null
          reflected_at: string | null
          reflection: string | null
          seq: number
          shift_range: unknown
          slot: string
          state: string
          state_changed_by: string | null
          state_reason: string | null
          student_email: string
          student_name: string
          wants_reminder: boolean
        }
        Insert: {
          attended?: boolean | null
          cancelled_at?: string | null
          checkin_device?: string | null
          client_request_id?: string | null
          created_at?: string
          id?: string
          opportunity_id: string
          overlap_exempt?: boolean
          promoted_at?: string | null
          reflected_at?: string | null
          reflection?: string | null
          seq?: never
          shift_range: unknown
          slot?: string
          state?: string
          state_changed_by?: string | null
          state_reason?: string | null
          student_email: string
          student_name: string
          wants_reminder?: boolean
        }
        Update: {
          attended?: boolean | null
          cancelled_at?: string | null
          checkin_device?: string | null
          client_request_id?: string | null
          created_at?: string
          id?: string
          opportunity_id?: string
          overlap_exempt?: boolean
          promoted_at?: string | null
          reflected_at?: string | null
          reflection?: string | null
          seq?: never
          shift_range?: unknown
          slot?: string
          state?: string
          state_changed_by?: string | null
          state_reason?: string | null
          student_email?: string
          student_name?: string
          wants_reminder?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "signups_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signups_student_email_roster_fkey"
            columns: ["student_email"]
            isOneToOne: false
            referencedRelation: "roster"
            referencedColumns: ["email"]
          },
        ]
      }
      student_messages: {
        Row: {
          author: string
          body: string
          created_at: string
          id: string
          signup_id: string | null
          student_email: string
        }
        Insert: {
          author: string
          body: string
          created_at?: string
          id?: string
          signup_id?: string | null
          student_email: string
        }
        Update: {
          author?: string
          body?: string
          created_at?: string
          id?: string
          signup_id?: string | null
          student_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_messages_signup_id_fkey"
            columns: ["signup_id"]
            isOneToOne: false
            referencedRelation: "signups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_messages_student_email_roster_fkey"
            columns: ["student_email"]
            isOneToOne: false
            referencedRelation: "roster"
            referencedColumns: ["email"]
          },
        ]
      }
      students: {
        Row: {
          asb_period: string | null
          auth_user_id: string | null
          created_at: string
          email: string
          grade_level: number | null
          name: string
          officer_role: string | null
          officer_scope: string
          student_id: string | null
          updated_at: string
        }
        Insert: {
          asb_period?: string | null
          auth_user_id?: string | null
          created_at?: string
          email: string
          grade_level?: number | null
          name: string
          officer_role?: string | null
          officer_scope?: string
          student_id?: string | null
          updated_at?: string
        }
        Update: {
          asb_period?: string | null
          auth_user_id?: string | null
          created_at?: string
          email?: string
          grade_level?: number | null
          name?: string
          officer_role?: string | null
          officer_scope?: string
          student_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "students_email_roster_fkey"
            columns: ["email"]
            isOneToOne: true
            referencedRelation: "roster"
            referencedColumns: ["email"]
          },
        ]
      }
      triage_decisions: {
        Row: {
          actor: string
          card_id: string
          decided_at: string
          decision: string
        }
        Insert: {
          actor: string
          card_id: string
          decided_at?: string
          decision: string
        }
        Update: {
          actor?: string
          card_id?: string
          decided_at?: string
          decision?: string
        }
        Relationships: []
      }
      triage_history: {
        Row: {
          actor: string
          at: string
          card_id: string
          decision: string
          id: string
          kind: string
          revert_data: Json
          reverted_at: string | null
          reverted_by: string | null
          session_id: string
          summary: string
        }
        Insert: {
          actor: string
          at?: string
          card_id: string
          decision: string
          id?: string
          kind: string
          revert_data: Json
          reverted_at?: string | null
          reverted_by?: string | null
          session_id: string
          summary: string
        }
        Update: {
          actor?: string
          at?: string
          card_id?: string
          decision?: string
          id?: string
          kind?: string
          revert_data?: Json
          reverted_at?: string | null
          reverted_by?: string | null
          session_id?: string
          summary?: string
        }
        Relationships: []
      }
      triage_snoozes: {
        Row: {
          card_id: string
          until: string
        }
        Insert: {
          card_id: string
          until: string
        }
        Update: {
          card_id?: string
          until?: string
        }
        Relationships: []
      }
    }
    Views: {
      leaderboard_totals: {
        Row: {
          display_name: string | null
          student_email: string | null
          total_hours: number | null
        }
        Relationships: [
          {
            foreignKeyName: "hours_entries_student_email_roster_fkey"
            columns: ["student_email"]
            isOneToOne: false
            referencedRelation: "roster"
            referencedColumns: ["email"]
          },
        ]
      }
      v_student_totals: {
        Row: {
          student_email: string | null
          student_name: string | null
          total_hours: number | null
        }
        Relationships: [
          {
            foreignKeyName: "hours_entries_student_email_roster_fkey"
            columns: ["student_email"]
            isOneToOne: false
            referencedRelation: "roster"
            referencedColumns: ["email"]
          },
        ]
      }
    }
    Functions: {
      active_signup_counts: {
        Args: { p_ids: string[] }
        Returns: {
          active_count: number
          opportunity_id: string
        }[]
      }
      add_asb_table_member: {
        Args: { p_actor: string; p_student_email: string; p_table_id: string }
        Returns: undefined
      }
      add_crew_members: {
        Args: { p_actor: string; p_crew_id: string; p_emails: string[] }
        Returns: number
      }
      adjust_hours_bulk: {
        Args: {
          p_actor: string
          p_batch_id: string
          p_emails: string[]
          p_hours: number
          p_note: string
        }
        Returns: Json
      }
      apply_series_schedule_reconciliation: {
        Args: {
          p_actor: string
          p_added: Json
          p_event_id: string
          p_pivot_id: string
          p_removed: string[]
          p_retained: Json
          p_scope: string
          p_series: Json
          p_series_id: string
        }
        Returns: Json
      }
      archive_event: {
        Args: { p_actor: string; p_id: string }
        Returns: undefined
      }
      archive_opportunity: {
        Args: { p_actor: string; p_id: string }
        Returns: undefined
      }
      at_risk_period_hours: {
        Args: { p_from: string; p_to: string }
        Returns: {
          email: string
          last_shift_on: string
          name: string
          period_hours: number
        }[]
      }
      begin_login_throttle_attempt: {
        Args: {
          p_key_version: number
          p_pair_digest: string
          p_scope: string
          p_source_digest: string
          p_subject_digest: string
        }
        Returns: {
          allowed: boolean
          retry_after_seconds: number
        }[]
      }
      cancel_signup: {
        Args: {
          p_actor: string
          p_as_staff?: boolean
          p_reason?: string
          p_signup_id: string
          p_student_message?: string
        }
        Returns: Json
      }
      change_account_email: {
        Args: { p_actor: string; p_from: string; p_to: string }
        Returns: undefined
      }
      check_confirmed_counts: { Args: never; Returns: number }
      check_in_atomic: {
        Args: { p_actor: string; p_device: string; p_signup_id: string }
        Returns: undefined
      }
      cleanup_login_throttle_buckets: {
        Args: { p_limit?: number }
        Returns: number
      }
      clear_checkin_device: {
        Args: { p_actor: string; p_reason: string; p_signup_id: string }
        Returns: undefined
      }
      clear_login_throttle_subject: {
        Args: {
          p_key_version: number
          p_scope: string
          p_subject_digest: string
        }
        Returns: number
      }
      create_asb_table: {
        Args: { p_actor: string; p_name: string }
        Returns: string
      }
      create_crew: {
        Args: {
          p_actor: string
          p_class_year: number
          p_club_name: string
          p_kind: string
          p_location: string
          p_name: string
        }
        Returns: string
      }
      create_crew_practice: {
        Args: {
          p_actor: string
          p_added: Json
          p_crew_id: string
          p_series: Json
        }
        Returns: Json
      }
      delete_asb_table: {
        Args: { p_actor: string; p_table_id: string }
        Returns: undefined
      }
      delete_event: {
        Args: { p_actor: string; p_id: string }
        Returns: undefined
      }
      delete_opportunity: {
        Args: { p_actor: string; p_id: string }
        Returns: undefined
      }
      display_name: { Args: { full_name: string }; Returns: string }
      gz_lock_and_gate: {
        Args: { p_opportunity_id: string; p_override: boolean }
        Returns: {
          archived_at: string | null
          bonus_hours: number
          capacity: number
          category: string
          color: string
          confirmed_count: number
          created_at: string
          created_by: string
          description: string
          details: string
          eligible_grades: number[] | null
          ends_at: string
          event_id: string
          hours_value: number
          id: string
          image_url: string | null
          location: string
          publish_at: string | null
          series_id: string | null
          shift_range: unknown
          starts_at: string
          status: string
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "opportunities"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      gz_place_signup: {
        Args: {
          p_actor: string
          p_email: string
          p_name: string
          p_opp: Database["public"]["Tables"]["opportunities"]["Row"]
          p_override: boolean
          p_request_id: string
          p_wants_reminder: boolean
        }
        Returns: {
          attended: boolean | null
          cancelled_at: string | null
          checkin_device: string | null
          client_request_id: string | null
          created_at: string
          id: string
          opportunity_id: string
          overlap_exempt: boolean
          promoted_at: string | null
          reflected_at: string | null
          reflection: string | null
          seq: number
          shift_range: unknown
          slot: string
          state: string
          state_changed_by: string | null
          state_reason: string | null
          student_email: string
          student_name: string
          wants_reminder: boolean
        }
        SetofOptions: {
          from: "*"
          to: "signups"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      gz_signup_result: {
        Args: { p_sig: Database["public"]["Tables"]["signups"]["Row"] }
        Returns: Json
      }
      issue_calendar_token: {
        Args: { p_actor: string; p_email: string; p_token_hash: string }
        Returns: string
      }
      issue_reset_code: {
        Args: { p_actor: string; p_code_hash: string; p_email: string }
        Returns: string
      }
      leaderboard_students: {
        Args: never
        Returns: {
          email: string
          grade_level: number
          name: string
          total_hours: number
        }[]
      }
      permanently_delete_student: {
        Args: { p_actor: string; p_email: string }
        Returns: undefined
      }
      record_login_throttle_success: {
        Args: {
          p_key_version: number
          p_pair_digest: string
          p_scope: string
          p_source_digest: string
        }
        Returns: undefined
      }
      redeem_reset_code: {
        Args: {
          p_code_hash: string
          p_email: string
          p_new_password_hash: string
        }
        Returns: boolean
      }
      remove_asb_table_member: {
        Args: { p_actor: string; p_student_email: string; p_table_id: string }
        Returns: undefined
      }
      remove_crew_members: {
        Args: { p_actor: string; p_crew_id: string; p_emails: string[] }
        Returns: number
      }
      rename_asb_table: {
        Args: { p_actor: string; p_name: string; p_table_id: string }
        Returns: undefined
      }
      reset_login_throttle_pair: {
        Args: { p_key_version: number; p_pair_digest: string; p_scope: string }
        Returns: undefined
      }
      resolve_triage_credit_decision: {
        Args: {
          p_actor: string
          p_card_id: string
          p_decision: string
          p_session_id: string
        }
        Returns: Json
      }
      set_app_setting: {
        Args: { p_actor: string; p_key: string; p_value: Json }
        Returns: undefined
      }
      set_attendance_atomic: {
        Args: { p_actor: string; p_attended: boolean; p_signup_id: string }
        Returns: undefined
      }
      set_attendance_bulk: {
        Args: {
          p_actor: string
          p_batch_id: string
          p_marks: Json
          p_opportunity_id: string
        }
        Returns: Json
      }
      set_lta_rota: {
        Args: { p_actor: string; p_table_id: string; p_week_start: string }
        Returns: undefined
      }
      set_lta_skip_date: {
        Args: {
          p_actor: string
          p_day: string
          p_reason: string
          p_skip: boolean
        }
        Returns: undefined
      }
      set_lta_status: {
        Args: {
          p_actor: string
          p_done: boolean
          p_table_id: string
          p_week_start: string
        }
        Returns: undefined
      }
      set_school_day: {
        Args: {
          p_actor: string
          p_day: string
          p_day_type: string
          p_note: string
        }
        Returns: undefined
      }
      set_signup_reflection: {
        Args: { p_email: string; p_signup_id: string; p_text: string }
        Returns: Json
      }
      signup_atomic: {
        Args: {
          p_actor: string
          p_email: string
          p_opportunity_id: string
          p_request_id: string
          p_staff_override?: boolean
          p_wants_reminder: boolean
        }
        Returns: Json
      }
      swap_lta_rota: {
        Args: {
          p_actor: string
          p_from_week: string
          p_table_a: string
          p_table_b: string
        }
        Returns: undefined
      }
      undo_hours_batch: {
        Args: { p_actor: string; p_batch_id: string }
        Returns: Json
      }
      undo_triage_credit_decision: {
        Args: { p_actor: string; p_history_id: string }
        Returns: Json
      }
      upsert_roster_batch: {
        Args: {
          p_actor: string
          p_diff_hash?: string
          p_dry_run: boolean
          p_file_name: string
          p_rows: Json
        }
        Returns: Json
      }
      upsert_student_profile: {
        Args: {
          p_email: string
          p_fields?: Json
          p_if_rostered?: boolean
          p_name: string
        }
        Returns: undefined
      }
      valid_grade_bands: { Args: { p_value: Json }; Returns: boolean }
      valid_grading_periods: { Args: { p_value: Json }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
