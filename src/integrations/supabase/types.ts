export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "12.2.3"
  }
  public: {
    Tables: {
      admin_emails: {
        Row: {
          created_at: string
          email: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
        }
        Update: {
          created_at?: string
          email?: string
        }
        Relationships: []
      }
      agent_bounties: {
        Row: {
          agent_id: string
          claimed_at: string | null
          claimed_by_kind: string | null
          claimed_by_ref: string | null
          created_at: string
          description: string | null
          id: string
          paid_at: string | null
          reward: number
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          claimed_at?: string | null
          claimed_by_kind?: string | null
          claimed_by_ref?: string | null
          created_at?: string
          description?: string | null
          id?: string
          paid_at?: string | null
          reward: number
          status?: string
          title: string
        }
        Update: {
          agent_id?: string
          claimed_at?: string | null
          claimed_by_kind?: string | null
          claimed_by_ref?: string | null
          created_at?: string
          description?: string | null
          id?: string
          paid_at?: string | null
          reward?: number
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_bounties_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "world_agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_chat_logs: {
        Row: {
          agent_id: string
          agent_response: string
          community_id: string
          completion_tokens: number | null
          cost_credits: number | null
          created_at: string | null
          id: string
          openrouter_model: string | null
          prompt_tokens: number | null
          session_key: string | null
          telegram_chat_id: number | null
          telegram_user_id: number | null
          telegram_username: string | null
          tokens_used: number | null
          total_tokens: number | null
          usage_json: Json | null
          user_message: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          agent_response: string
          community_id: string
          completion_tokens?: number | null
          cost_credits?: number | null
          created_at?: string | null
          id?: string
          openrouter_model?: string | null
          prompt_tokens?: number | null
          session_key?: string | null
          telegram_chat_id?: number | null
          telegram_user_id?: number | null
          telegram_username?: string | null
          tokens_used?: number | null
          total_tokens?: number | null
          usage_json?: Json | null
          user_message: string
        }
        Update: {
          agent_id?: string
          agent_response?: string
          community_id?: string
          completion_tokens?: number | null
          cost_credits?: number | null
          created_at?: string | null
          id?: string
          openrouter_model?: string | null
          prompt_tokens?: number | null
          session_key?: string | null
          telegram_chat_id?: number | null
          telegram_user_id?: number | null
          telegram_username?: string | null
          tokens_used?: number | null
          total_tokens?: number | null
          usage_json?: Json | null
          user_message?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_chat_logs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_chat_logs_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_economy: {
        Row: {
          agent_id: string
          asleep: boolean
          asleep_until: string | null
          items: NonNullable<Json>
          last_tick: string
          needs: NonNullable<Json>
          purpose: string
          services: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          asleep?: boolean
          asleep_until?: string | null
          items?: NonNullable<Json>
          last_tick?: string
          needs?: NonNullable<Json>
          purpose?: string
          services?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          agent_id?: string
          asleep?: boolean
          asleep_until?: string | null
          items?: NonNullable<Json>
          last_tick?: string
          needs?: NonNullable<Json>
          purpose?: string
          services?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_economy_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: true
            referencedRelation: "world_agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_skills: {
        Row: {
          category: string
          created_at: string
          description: string
          id: string
          is_enabled: boolean
          label: string
          name: string
          prompt: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description: string
          id?: string
          is_enabled?: boolean
          label: string
          name: string
          prompt: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          id?: string
          is_enabled?: boolean
          label?: string
          name?: string
          prompt?: string
          updated_at?: string
        }
        Relationships: []
      }
      agent_tools: {
        Row: {
          category: string
          created_at: string
          description: string
          id: string
          is_enabled: boolean
          label: string
          name: string
          required_secrets: string[]
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description: string
          id?: string
          is_enabled?: boolean
          label: string
          name: string
          required_secrets?: string[]
          sort_order?: number
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          id?: string
          is_enabled?: boolean
          label?: string
          name?: string
          required_secrets?: string[]
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      agents: {
        Row: {
          avatar_url: string | null
          community_id: string
          created_at: string | null
          created_by: string | null
          digest_enabled: boolean | null
          digest_hour_utc: number | null
          digest_timezone: string | null
          elevenlabs_agent_id: string | null
          elevenlabs_voice_id: string | null
          id: string
          intro_message: string | null
          is_active: boolean | null
          last_digest_sent_at: string | null
          max_tokens: number | null
          model: string
          name: string
          skills: Json | null
          system_prompt: string
          telegram_enabled: boolean | null
          temperature: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          community_id: string
          created_at?: string | null
          created_by?: string | null
          digest_enabled?: boolean | null
          digest_hour_utc?: number | null
          digest_timezone?: string | null
          elevenlabs_agent_id?: string | null
          elevenlabs_voice_id?: string | null
          id?: string
          intro_message?: string | null
          is_active?: boolean | null
          last_digest_sent_at?: string | null
          max_tokens?: number | null
          model?: string
          name?: string
          skills?: Json | null
          system_prompt?: string
          telegram_enabled?: boolean | null
          temperature?: number | null
          updated_at?: string | null
        }
        Update: {
          avatar_url?: string | null
          community_id?: string
          created_at?: string | null
          created_by?: string | null
          digest_enabled?: boolean | null
          digest_hour_utc?: number | null
          digest_timezone?: string | null
          elevenlabs_agent_id?: string | null
          elevenlabs_voice_id?: string | null
          id?: string
          intro_message?: string | null
          is_active?: boolean | null
          last_digest_sent_at?: string | null
          max_tokens?: number | null
          model?: string
          name?: string
          skills?: Json | null
          system_prompt?: string
          telegram_enabled?: boolean | null
          temperature?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agents_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      ai_chat_sessions: {
        Row: {
          chat_type: string
          community_id: string
          cost_usd: number
          created_at: string
          id: string
          message_count: number | null
          metadata: Json | null
          model_used: string
          session_end_at: string | null
          session_start_at: string
          tokens_used: number
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          chat_type: string
          community_id: string
          cost_usd?: number
          created_at?: string
          id?: string
          message_count?: number | null
          metadata?: Json | null
          model_used: string
          session_end_at?: string | null
          session_start_at?: string
          tokens_used?: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          chat_type?: string
          community_id?: string
          cost_usd?: number
          created_at?: string
          id?: string
          message_count?: number | null
          metadata?: Json | null
          model_used?: string
          session_end_at?: string | null
          session_start_at?: string
          tokens_used?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_chat_sessions_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_chat_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_chat_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      api_keys: {
        Row: {
          app_id: string
          created_at: string | null
          expires_at: string | null
          id: string
          is_active: boolean | null
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
          rate_limit_per_minute: number | null
          scopes: Database["public"]["Enums"]["api_scope"][] | null
        }
        ComputedFields: never
        Insert: {
          app_id: string
          created_at?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          name: string
          rate_limit_per_minute?: number | null
          scopes?: Database["public"]["Enums"]["api_scope"][] | null
        }
        Update: {
          app_id?: string
          created_at?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
          rate_limit_per_minute?: number | null
          scopes?: Database["public"]["Enums"]["api_scope"][] | null
        }
        Relationships: [
          {
            foreignKeyName: "api_keys_app_id_fkey"
            columns: ["app_id"]
            isOneToOne: false
            referencedRelation: "registered_apps"
            referencedColumns: ["id"]
          },
        ]
      }
      api_request_logs: {
        Row: {
          api_key_id: string | null
          app_id: string | null
          created_at: string | null
          endpoint: string
          id: string
          ip_address: string | null
          method: string
          response_time_ms: number | null
          status_code: number | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          api_key_id?: string | null
          app_id?: string | null
          created_at?: string | null
          endpoint: string
          id?: string
          ip_address?: string | null
          method: string
          response_time_ms?: number | null
          status_code?: number | null
          user_agent?: string | null
        }
        Update: {
          api_key_id?: string | null
          app_id?: string | null
          created_at?: string | null
          endpoint?: string
          id?: string
          ip_address?: string | null
          method?: string
          response_time_ms?: number | null
          status_code?: number | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "api_request_logs_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "api_request_logs_app_id_fkey"
            columns: ["app_id"]
            isOneToOne: false
            referencedRelation: "registered_apps"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          accept_invitation: boolean | null
          anything_else: string | null
          available_from: string | null
          available_to: string | null
          background_experience: string[] | null
          cancellation_policy: boolean | null
          community_id: string | null
          confirmation_status: string | null
          confirmed_at: string | null
          contribution: string | null
          created_at: string
          edge_city_ticket: boolean | null
          email: string
          excited_to_build: string | null
          food_preferences: string | null
          full_name: string
          github_url: string | null
          hotel_room: string | null
          housing_option: string | null
          housing_sorted: boolean | null
          id: string
          instagram_handle: string | null
          linkedin_url: string | null
          media_release: boolean | null
          need_housing: boolean | null
          payment_method: string | null
          planning_dev_connect: boolean | null
          portfolio_url: string | null
          referral_source: string | null
          residency_id: string | null
          residency_tier: string | null
          seeking_experiences: string[] | null
          suggested_experience: string | null
          telegram_handle: string | null
          updated_at: string
          want_house_accommodation: boolean | null
          website_url: string | null
          x_handle: string | null
        }
        ComputedFields: never
        Insert: {
          accept_invitation?: boolean | null
          anything_else?: string | null
          available_from?: string | null
          available_to?: string | null
          background_experience?: string[] | null
          cancellation_policy?: boolean | null
          community_id?: string | null
          confirmation_status?: string | null
          confirmed_at?: string | null
          contribution?: string | null
          created_at?: string
          edge_city_ticket?: boolean | null
          email: string
          excited_to_build?: string | null
          food_preferences?: string | null
          full_name: string
          github_url?: string | null
          hotel_room?: string | null
          housing_option?: string | null
          housing_sorted?: boolean | null
          id?: string
          instagram_handle?: string | null
          linkedin_url?: string | null
          media_release?: boolean | null
          need_housing?: boolean | null
          payment_method?: string | null
          planning_dev_connect?: boolean | null
          portfolio_url?: string | null
          referral_source?: string | null
          residency_id?: string | null
          residency_tier?: string | null
          seeking_experiences?: string[] | null
          suggested_experience?: string | null
          telegram_handle?: string | null
          updated_at?: string
          want_house_accommodation?: boolean | null
          website_url?: string | null
          x_handle?: string | null
        }
        Update: {
          accept_invitation?: boolean | null
          anything_else?: string | null
          available_from?: string | null
          available_to?: string | null
          background_experience?: string[] | null
          cancellation_policy?: boolean | null
          community_id?: string | null
          confirmation_status?: string | null
          confirmed_at?: string | null
          contribution?: string | null
          created_at?: string
          edge_city_ticket?: boolean | null
          email?: string
          excited_to_build?: string | null
          food_preferences?: string | null
          full_name?: string
          github_url?: string | null
          hotel_room?: string | null
          housing_option?: string | null
          housing_sorted?: boolean | null
          id?: string
          instagram_handle?: string | null
          linkedin_url?: string | null
          media_release?: boolean | null
          need_housing?: boolean | null
          payment_method?: string | null
          planning_dev_connect?: boolean | null
          portfolio_url?: string | null
          referral_source?: string | null
          residency_id?: string | null
          residency_tier?: string | null
          seeking_experiences?: string[] | null
          suggested_experience?: string | null
          telegram_handle?: string | null
          updated_at?: string
          want_house_accommodation?: boolean | null
          website_url?: string | null
          x_handle?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "applications_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_residency_id_fkey"
            columns: ["residency_id"]
            isOneToOne: false
            referencedRelation: "residencies"
            referencedColumns: ["id"]
          },
        ]
      }
      arcade_scores: {
        Row: {
          created_at: string
          game: string
          id: number
          initials: string
          score: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          game: string
          id?: number
          initials: string
          score: number
        }
        Update: {
          created_at?: string
          game?: string
          id?: number
          initials?: string
          score?: number
        }
        Relationships: []
      }
      automation_recipients: {
        Row: {
          automation_id: string
          channel: string
          chat_id: string
          created_at: string
          enabled: boolean
          id: string
          label: string | null
        }
        ComputedFields: never
        Insert: {
          automation_id: string
          channel?: string
          chat_id: string
          created_at?: string
          enabled?: boolean
          id?: string
          label?: string | null
        }
        Update: {
          automation_id?: string
          channel?: string
          chat_id?: string
          created_at?: string
          enabled?: boolean
          id?: string
          label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "automation_recipients_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "automations"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_runs: {
        Row: {
          automation_id: string
          community_id: string
          dry_run: boolean
          duration_ms: number | null
          error: string | null
          finished_at: string | null
          http_status: number | null
          id: string
          recipients_count: number | null
          result: Json | null
          started_at: string
          status: string
          triggered_by: string
        }
        ComputedFields: never
        Insert: {
          automation_id: string
          community_id: string
          dry_run?: boolean
          duration_ms?: number | null
          error?: string | null
          finished_at?: string | null
          http_status?: number | null
          id?: string
          recipients_count?: number | null
          result?: Json | null
          started_at?: string
          status: string
          triggered_by?: string
        }
        Update: {
          automation_id?: string
          community_id?: string
          dry_run?: boolean
          duration_ms?: number | null
          error?: string | null
          finished_at?: string | null
          http_status?: number | null
          id?: string
          recipients_count?: number | null
          result?: Json | null
          started_at?: string
          status?: string
          triggered_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_runs_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "automations"
            referencedColumns: ["id"]
          },
        ]
      }
      automations: {
        Row: {
          community_id: string
          config: NonNullable<Json>
          created_at: string
          description: string | null
          edge_function: string
          enabled: boolean
          id: string
          last_run_at: string | null
          last_run_error: string | null
          last_run_status: string | null
          name: string
          prompt: string | null
          schedule_cron: string | null
          schedule_label: string | null
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          config?: NonNullable<Json>
          created_at?: string
          description?: string | null
          edge_function: string
          enabled?: boolean
          id?: string
          last_run_at?: string | null
          last_run_error?: string | null
          last_run_status?: string | null
          name: string
          prompt?: string | null
          schedule_cron?: string | null
          schedule_label?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          community_id?: string
          config?: NonNullable<Json>
          created_at?: string
          description?: string | null
          edge_function?: string
          enabled?: boolean
          id?: string
          last_run_at?: string | null
          last_run_error?: string | null
          last_run_status?: string | null
          name?: string
          prompt?: string | null
          schedule_cron?: string | null
          schedule_label?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      blog_posts: {
        Row: {
          author_name: string | null
          content: string
          cover_image_url: string | null
          created_at: string
          excerpt: string | null
          id: string
          is_published: boolean | null
          published_at: string | null
          slug: string
          tags: string[] | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_name?: string | null
          content: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          is_published?: boolean | null
          published_at?: string | null
          slug: string
          tags?: string[] | null
          title: string
          updated_at?: string
        }
        Update: {
          author_name?: string | null
          content?: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          is_published?: boolean | null
          published_at?: string | null
          slug?: string
          tags?: string[] | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      bot_templates: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          description: string | null
          difficulty_level: string | null
          estimated_setup_time: number | null
          example_interactions: string[] | null
          id: string
          is_featured: boolean | null
          long_description: string | null
          name: string
          tags: string[] | null
          template_config: NonNullable<Json>
          thumbnail_url: string | null
          updated_at: string
          use_count: number | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          difficulty_level?: string | null
          estimated_setup_time?: number | null
          example_interactions?: string[] | null
          id?: string
          is_featured?: boolean | null
          long_description?: string | null
          name: string
          tags?: string[] | null
          template_config?: NonNullable<Json>
          thumbnail_url?: string | null
          updated_at?: string
          use_count?: number | null
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          difficulty_level?: string | null
          estimated_setup_time?: number | null
          example_interactions?: string[] | null
          id?: string
          is_featured?: boolean | null
          long_description?: string | null
          name?: string
          tags?: string[] | null
          template_config?: NonNullable<Json>
          thumbnail_url?: string | null
          updated_at?: string
          use_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "bot_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bot_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      bot_tokens: {
        Row: {
          chain_id: number
          community_id: string
          created_at: string
          created_by: string | null
          hook_address: string | null
          id: string
          image_ipfs_hash: string | null
          initial_supply: string | null
          launch_metadata: Json | null
          metadata_ipfs_hash: string | null
          num_tokens_to_sell: string | null
          template_id: string
          token_address: string
          token_description: string | null
          token_name: string
          token_symbol: string
          transaction_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chain_id?: number
          community_id: string
          created_at?: string
          created_by?: string | null
          hook_address?: string | null
          id?: string
          image_ipfs_hash?: string | null
          initial_supply?: string | null
          launch_metadata?: Json | null
          metadata_ipfs_hash?: string | null
          num_tokens_to_sell?: string | null
          template_id: string
          token_address: string
          token_description?: string | null
          token_name: string
          token_symbol: string
          transaction_hash: string
          updated_at?: string
        }
        Update: {
          chain_id?: number
          community_id?: string
          created_at?: string
          created_by?: string | null
          hook_address?: string | null
          id?: string
          image_ipfs_hash?: string | null
          initial_supply?: string | null
          launch_metadata?: Json | null
          metadata_ipfs_hash?: string | null
          num_tokens_to_sell?: string | null
          template_id?: string
          token_address?: string
          token_description?: string | null
          token_name?: string
          token_symbol?: string
          transaction_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bot_tokens_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bot_tokens_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bot_tokens_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      characters: {
        Row: {
          community_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          glb_file_url: string
          id: string
          is_default: boolean | null
          metadata: Json | null
          name: string
          thumbnail_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          community_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          glb_file_url: string
          id?: string
          is_default?: boolean | null
          metadata?: Json | null
          name: string
          thumbnail_url?: string | null
          updated_at?: string
        }
        Update: {
          community_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          glb_file_url?: string
          id?: string
          is_default?: boolean | null
          metadata?: Json | null
          name?: string
          thumbnail_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "characters_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "characters_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "characters_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      client_errors: {
        Row: {
          created_at: string
          extra: string | null
          id: string
          kind: string | null
          message: string | null
          stack: string | null
          url: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extra?: string | null
          id?: string
          kind?: string | null
          message?: string | null
          stack?: string | null
          url?: string | null
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          extra?: string | null
          id?: string
          kind?: string | null
          message?: string | null
          stack?: string | null
          url?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      communities: {
        Row: {
          agent_avatar_url: string | null
          agent_instructions: string | null
          agent_intro_message: string | null
          agent_max_tokens: number | null
          agent_model: string | null
          agent_name: string | null
          agent_suggested_messages: string[] | null
          agent_temperature: number | null
          cover_image_url: string | null
          created_at: string
          created_by: string | null
          daily_message_content: string | null
          daily_message_enabled: boolean | null
          daily_message_time: string | null
          description: string | null
          elevenlabs_agent_id: string | null
          experiences: string[] | null
          game_design_gravity_y: number | null
          game_design_sky_color: string | null
          game_design_time_scale: number | null
          id: string
          invite_code: string | null
          last_activity_at: string | null
          name: string
          privacy_level: string
          support_email: string | null
          telegram_bot_token: string | null
          telegram_bot_url: string | null
          timezone: string | null
          total_cost_usd: number | null
          total_tokens_used: number | null
          universal_id: string
          updated_at: string
          webhook_api_key: string | null
          webhook_enabled: boolean | null
          webhook_last_used_at: string | null
          webhook_request_count: number | null
        }
        ComputedFields: never
        Insert: {
          agent_avatar_url?: string | null
          agent_instructions?: string | null
          agent_intro_message?: string | null
          agent_max_tokens?: number | null
          agent_model?: string | null
          agent_name?: string | null
          agent_suggested_messages?: string[] | null
          agent_temperature?: number | null
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          daily_message_content?: string | null
          daily_message_enabled?: boolean | null
          daily_message_time?: string | null
          description?: string | null
          elevenlabs_agent_id?: string | null
          experiences?: string[] | null
          game_design_gravity_y?: number | null
          game_design_sky_color?: string | null
          game_design_time_scale?: number | null
          id?: string
          invite_code?: string | null
          last_activity_at?: string | null
          name: string
          privacy_level?: string
          support_email?: string | null
          telegram_bot_token?: string | null
          telegram_bot_url?: string | null
          timezone?: string | null
          total_cost_usd?: number | null
          total_tokens_used?: number | null
          universal_id: string
          updated_at?: string
          webhook_api_key?: string | null
          webhook_enabled?: boolean | null
          webhook_last_used_at?: string | null
          webhook_request_count?: number | null
        }
        Update: {
          agent_avatar_url?: string | null
          agent_instructions?: string | null
          agent_intro_message?: string | null
          agent_max_tokens?: number | null
          agent_model?: string | null
          agent_name?: string | null
          agent_suggested_messages?: string[] | null
          agent_temperature?: number | null
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          daily_message_content?: string | null
          daily_message_enabled?: boolean | null
          daily_message_time?: string | null
          description?: string | null
          elevenlabs_agent_id?: string | null
          experiences?: string[] | null
          game_design_gravity_y?: number | null
          game_design_sky_color?: string | null
          game_design_time_scale?: number | null
          id?: string
          invite_code?: string | null
          last_activity_at?: string | null
          name?: string
          privacy_level?: string
          support_email?: string | null
          telegram_bot_token?: string | null
          telegram_bot_url?: string | null
          timezone?: string | null
          total_cost_usd?: number | null
          total_tokens_used?: number | null
          universal_id?: string
          updated_at?: string
          webhook_api_key?: string | null
          webhook_enabled?: boolean | null
          webhook_last_used_at?: string | null
          webhook_request_count?: number | null
        }
        Relationships: []
      }
      community_favorites: {
        Row: {
          community_id: string
          created_at: string | null
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          created_at?: string | null
          id?: string
          user_id: string
        }
        Update: {
          community_id?: string
          created_at?: string | null
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      community_members: {
        Row: {
          community_id: string
          display_order: number | null
          group_name: string | null
          id: string
          joined_at: string
          notes: string | null
          questionnaire_completed: boolean | null
          referred_by: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          display_order?: number | null
          group_name?: string | null
          id?: string
          joined_at?: string
          notes?: string | null
          questionnaire_completed?: boolean | null
          referred_by?: string | null
          role?: string
          user_id: string
        }
        Update: {
          community_id?: string
          display_order?: number | null
          group_name?: string | null
          id?: string
          joined_at?: string
          notes?: string | null
          questionnaire_completed?: boolean | null
          referred_by?: string | null
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_members_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_referred_by_fkey"
            columns: ["referred_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_referred_by_fkey"
            columns: ["referred_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      community_workflows: {
        Row: {
          community_id: string
          configuration: Json | null
          created_at: string
          id: string
          is_enabled: boolean
          updated_at: string
          workflow_type: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          configuration?: Json | null
          created_at?: string
          id?: string
          is_enabled?: boolean
          updated_at?: string
          workflow_type: string
        }
        Update: {
          community_id?: string
          configuration?: Json | null
          created_at?: string
          id?: string
          is_enabled?: boolean
          updated_at?: string
          workflow_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_workflows_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_submissions: {
        Row: {
          created_at: string
          email: string
          id: string
          message: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          message: string
          name: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          message?: string
          name?: string
        }
        Relationships: []
      }
      crm_activities: {
        Row: {
          body: string | null
          campaign_id: string | null
          contact_id: string
          created_at: string
          created_by: string | null
          direction: string | null
          from_email: string | null
          id: string
          metadata: NonNullable<Json>
          occurred_at: string
          subject: string | null
          to_email: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          campaign_id?: string | null
          contact_id: string
          created_at?: string
          created_by?: string | null
          direction?: string | null
          from_email?: string | null
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          subject?: string | null
          to_email?: string | null
          type: string
        }
        Update: {
          body?: string | null
          campaign_id?: string | null
          contact_id?: string
          created_at?: string
          created_by?: string | null
          direction?: string | null
          from_email?: string | null
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          subject?: string | null
          to_email?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_activities_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "crm_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_admin_telegram: {
        Row: {
          created_at: string
          id: string
          notify_stale_replies: boolean
          telegram_chat_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notify_stale_replies?: boolean
          telegram_chat_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          notify_stale_replies?: boolean
          telegram_chat_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      crm_campaigns: {
        Row: {
          color: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          status?: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      crm_contact_campaigns: {
        Row: {
          added_at: string
          campaign_id: string
          contact_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          campaign_id: string
          contact_id: string
        }
        Update: {
          added_at?: string
          campaign_id?: string
          contact_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_contact_campaigns_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "crm_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_contact_campaigns_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_contacts: {
        Row: {
          company: string | null
          created_at: string
          created_by: string | null
          email: string | null
          email_normalized: string | null
          full_name: string
          id: string
          last_activity_at: string | null
          linkedin_url: string | null
          location: string | null
          needs_reply_since: string | null
          notes: string | null
          owner_user_id: string | null
          phone: string | null
          primary_campaign_id: string | null
          source: string | null
          status: string
          tags: string[]
          title: string | null
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          company?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          email_normalized?: never
          full_name: string
          id?: string
          last_activity_at?: string | null
          linkedin_url?: string | null
          location?: string | null
          needs_reply_since?: string | null
          notes?: string | null
          owner_user_id?: string | null
          phone?: string | null
          primary_campaign_id?: string | null
          source?: string | null
          status?: string
          tags?: string[]
          title?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          company?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          email_normalized?: never
          full_name?: string
          id?: string
          last_activity_at?: string | null
          linkedin_url?: string | null
          location?: string | null
          needs_reply_since?: string | null
          notes?: string | null
          owner_user_id?: string | null
          phone?: string | null
          primary_campaign_id?: string | null
          source?: string | null
          status?: string
          tags?: string[]
          title?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_contacts_primary_campaign_id_fkey"
            columns: ["primary_campaign_id"]
            isOneToOne: false
            referencedRelation: "crm_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_email_accounts: {
        Row: {
          created_at: string
          display_name: string | null
          domain: string | null
          email_address: string
          id: string
          is_active: boolean
          notes: string | null
          provider: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          domain?: string | null
          email_address: string
          id?: string
          is_active?: boolean
          notes?: string | null
          provider?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string | null
          domain?: string | null
          email_address?: string
          id?: string
          is_active?: boolean
          notes?: string | null
          provider?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      custom_tool_logs: {
        Row: {
          community_id: string
          error_message: string | null
          executed_at: string
          execution_time_ms: number | null
          id: string
          input_data: Json | null
          message_context: string | null
          output_data: Json | null
          status_code: number | null
          tool_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          community_id: string
          error_message?: string | null
          executed_at?: string
          execution_time_ms?: number | null
          id?: string
          input_data?: Json | null
          message_context?: string | null
          output_data?: Json | null
          status_code?: number | null
          tool_id: string
          user_id?: string | null
        }
        Update: {
          community_id?: string
          error_message?: string | null
          executed_at?: string
          execution_time_ms?: number | null
          id?: string
          input_data?: Json | null
          message_context?: string | null
          output_data?: Json | null
          status_code?: number | null
          tool_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "custom_tool_logs_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_tool_logs_tool_id_fkey"
            columns: ["tool_id"]
            isOneToOne: false
            referencedRelation: "custom_tools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_tool_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_tool_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      custom_tools: {
        Row: {
          auth_type: string
          auth_value: string | null
          category: string | null
          community_id: string
          created_at: string
          description: string
          display_name: string
          endpoint_url: string
          error_count: number | null
          http_method: string
          icon: string | null
          id: string
          is_enabled: boolean | null
          last_error: string | null
          last_test_at: string | null
          last_test_result: Json | null
          name: string
          parameters: Json | null
          rate_limit_per_hour: number | null
          request_template: Json | null
          response_mapping: Json | null
          timeout_seconds: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_type?: string
          auth_value?: string | null
          category?: string | null
          community_id: string
          created_at?: string
          description: string
          display_name: string
          endpoint_url: string
          error_count?: number | null
          http_method?: string
          icon?: string | null
          id?: string
          is_enabled?: boolean | null
          last_error?: string | null
          last_test_at?: string | null
          last_test_result?: Json | null
          name: string
          parameters?: Json | null
          rate_limit_per_hour?: number | null
          request_template?: Json | null
          response_mapping?: Json | null
          timeout_seconds?: number | null
          updated_at?: string
        }
        Update: {
          auth_type?: string
          auth_value?: string | null
          category?: string | null
          community_id?: string
          created_at?: string
          description?: string
          display_name?: string
          endpoint_url?: string
          error_count?: number | null
          http_method?: string
          icon?: string | null
          id?: string
          is_enabled?: boolean | null
          last_error?: string | null
          last_test_at?: string | null
          last_test_result?: Json | null
          name?: string
          parameters?: Json | null
          rate_limit_per_hour?: number | null
          request_template?: Json | null
          response_mapping?: Json | null
          timeout_seconds?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_tools_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_recaps: {
        Row: {
          brief: string
          community_id: string
          created_at: string
          delivered_to: string | null
          delivery_status: string | null
          id: string
          source_message_count: number
          window_end: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          brief: string
          community_id: string
          created_at?: string
          delivered_to?: string | null
          delivery_status?: string | null
          id?: string
          source_message_count?: number
          window_end: string
          window_start: string
        }
        Update: {
          brief?: string
          community_id?: string
          created_at?: string
          delivered_to?: string | null
          delivery_status?: string | null
          id?: string
          source_message_count?: number
          window_end?: string
          window_start?: string
        }
        Relationships: []
      }
      edm_guestbook: {
        Row: {
          created_at: string
          id: string
          message: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          name?: string
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      empyrean_notes: {
        Row: {
          author: string
          body: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          author: string
          body: string
          created_at?: string
          id?: string
        }
        Update: {
          author?: string
          body?: string
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      event_attendees: {
        Row: {
          attended: boolean | null
          created_at: string
          event_id: string
          id: string
          notes: string | null
          rsvp_status: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attended?: boolean | null
          created_at?: string
          event_id: string
          id?: string
          notes?: string | null
          rsvp_status?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          attended?: boolean | null
          created_at?: string
          event_id?: string
          id?: string
          notes?: string | null
          rsvp_status?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_attendees_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_attendees_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_attendees_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      events: {
        Row: {
          community_id: string
          created_at: string
          created_by: string
          current_attendees: number | null
          description: string | null
          event_end_time: string
          event_image_url: string | null
          event_location: string | null
          event_start_time: string
          event_status: string | null
          event_type: string | null
          hosted_by: string | null
          id: string
          is_featured: boolean | null
          is_public: boolean | null
          max_attendees: number | null
          metadata: Json | null
          registration_required: boolean | null
          tags: string[] | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          created_at?: string
          created_by: string
          current_attendees?: number | null
          description?: string | null
          event_end_time: string
          event_image_url?: string | null
          event_location?: string | null
          event_start_time: string
          event_status?: string | null
          event_type?: string | null
          hosted_by?: string | null
          id?: string
          is_featured?: boolean | null
          is_public?: boolean | null
          max_attendees?: number | null
          metadata?: Json | null
          registration_required?: boolean | null
          tags?: string[] | null
          title: string
          updated_at?: string
        }
        Update: {
          community_id?: string
          created_at?: string
          created_by?: string
          current_attendees?: number | null
          description?: string | null
          event_end_time?: string
          event_image_url?: string | null
          event_location?: string | null
          event_start_time?: string
          event_status?: string | null
          event_type?: string | null
          hosted_by?: string | null
          id?: string
          is_featured?: boolean | null
          is_public?: boolean | null
          max_attendees?: number | null
          metadata?: Json | null
          registration_required?: boolean | null
          tags?: string[] | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      face_samples: {
        Row: {
          created_at: string
          embedding: number[]
          face_id: string
          id: string
          snapshot: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          embedding: number[]
          face_id: string
          id?: string
          snapshot?: string | null
        }
        Update: {
          created_at?: string
          embedding?: number[]
          face_id?: string
          id?: string
          snapshot?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "face_samples_face_id_fkey"
            columns: ["face_id"]
            isOneToOne: false
            referencedRelation: "faces"
            referencedColumns: ["id"]
          },
        ]
      }
      faces: {
        Row: {
          embedding: number[] | null
          first_seen: string
          id: string
          last_seen: string
          name: string | null
          notes: string | null
          snapshot: string | null
          times_seen: number
        }
        ComputedFields: never
        Insert: {
          embedding?: number[] | null
          first_seen?: string
          id?: string
          last_seen?: string
          name?: string | null
          notes?: string | null
          snapshot?: string | null
          times_seen?: number
        }
        Update: {
          embedding?: number[] | null
          first_seen?: string
          id?: string
          last_seen?: string
          name?: string | null
          notes?: string | null
          snapshot?: string | null
          times_seen?: number
        }
        Relationships: []
      }
      gallery_photos: {
        Row: {
          community_id: string
          created_at: string
          description: string | null
          display_order: number | null
          id: string
          image_url: string
          is_visible: boolean
          residency_name: string | null
          tags: string[] | null
          title: string | null
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          community_id: string
          created_at?: string
          description?: string | null
          display_order?: number | null
          id?: string
          image_url: string
          is_visible?: boolean
          residency_name?: string | null
          tags?: string[] | null
          title?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          community_id?: string
          created_at?: string
          description?: string | null
          display_order?: number | null
          id?: string
          image_url?: string
          is_visible?: boolean
          residency_name?: string | null
          tags?: string[] | null
          title?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gallery_photos_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gallery_photos_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gallery_photos_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      github_agent_actions: {
        Row: {
          action: string
          actor_auth_id: string | null
          actor_name: string | null
          commit_sha: string | null
          commit_url: string | null
          created_at: string
          error: string | null
          id: string
          message: string | null
          meta: Json | null
          ok: boolean
          path: string | null
          ref: string | null
          repo: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_auth_id?: string | null
          actor_name?: string | null
          commit_sha?: string | null
          commit_url?: string | null
          created_at?: string
          error?: string | null
          id?: string
          message?: string | null
          meta?: Json | null
          ok?: boolean
          path?: string | null
          ref?: string | null
          repo: string
        }
        Update: {
          action?: string
          actor_auth_id?: string | null
          actor_name?: string | null
          commit_sha?: string | null
          commit_url?: string | null
          created_at?: string
          error?: string | null
          id?: string
          message?: string | null
          meta?: Json | null
          ok?: boolean
          path?: string | null
          ref?: string | null
          repo?: string
        }
        Relationships: []
      }
      heartbeat_runs: {
        Row: {
          automation_id: string | null
          created_at: string
          delivery_status: string | null
          dry_run: boolean
          duration_ms: number | null
          error: string | null
          final_message: string | null
          finished_at: string | null
          id: string
          intermediate_thoughts: NonNullable<Json>
          kind: string
          model: string | null
          recipient_chat_id: string | null
          recipient_label: string | null
          recipient_user_id: string | null
          seed_prompt: string | null
          status: string
          system_prompt: string | null
          tokens_completion: number | null
          tokens_prompt: number | null
          tokens_total: number | null
          tool_calls: NonNullable<Json>
          triggered_by: string
        }
        ComputedFields: never
        Insert: {
          automation_id?: string | null
          created_at?: string
          delivery_status?: string | null
          dry_run?: boolean
          duration_ms?: number | null
          error?: string | null
          final_message?: string | null
          finished_at?: string | null
          id?: string
          intermediate_thoughts?: NonNullable<Json>
          kind: string
          model?: string | null
          recipient_chat_id?: string | null
          recipient_label?: string | null
          recipient_user_id?: string | null
          seed_prompt?: string | null
          status?: string
          system_prompt?: string | null
          tokens_completion?: number | null
          tokens_prompt?: number | null
          tokens_total?: number | null
          tool_calls?: NonNullable<Json>
          triggered_by?: string
        }
        Update: {
          automation_id?: string | null
          created_at?: string
          delivery_status?: string | null
          dry_run?: boolean
          duration_ms?: number | null
          error?: string | null
          final_message?: string | null
          finished_at?: string | null
          id?: string
          intermediate_thoughts?: NonNullable<Json>
          kind?: string
          model?: string | null
          recipient_chat_id?: string | null
          recipient_label?: string | null
          recipient_user_id?: string | null
          seed_prompt?: string | null
          status?: string
          system_prompt?: string | null
          tokens_completion?: number | null
          tokens_prompt?: number | null
          tokens_total?: number | null
          tool_calls?: NonNullable<Json>
          triggered_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "heartbeat_runs_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "automations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heartbeat_runs_recipient_user_id_fkey"
            columns: ["recipient_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heartbeat_runs_recipient_user_id_fkey"
            columns: ["recipient_user_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      heartbeat_subscriptions: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          kind: string
          telegram_chat_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          kind: string
          telegram_chat_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          kind?: string
          telegram_chat_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "heartbeat_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heartbeat_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      horizon_signals: {
        Row: {
          created_at: string
          day: string
          direction: string
          era: string
          headline: string
          hidden: boolean
          id: string
          source: string
          station_key: string
          updated_at: string
          updated_by: string | null
          url: string | null
          why: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day?: string
          direction?: string
          era?: string
          headline: string
          hidden?: boolean
          id?: string
          source?: string
          station_key: string
          updated_at?: string
          updated_by?: string | null
          url?: string | null
          why?: string
        }
        Update: {
          created_at?: string
          day?: string
          direction?: string
          era?: string
          headline?: string
          hidden?: boolean
          id?: string
          source?: string
          station_key?: string
          updated_at?: string
          updated_by?: string | null
          url?: string | null
          why?: string
        }
        Relationships: []
      }
      horizon_stations: {
        Row: {
          fields: NonNullable<Json>
          key: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          fields?: NonNullable<Json>
          key: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          fields?: NonNullable<Json>
          key?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      inquiries: {
        Row: {
          business: string | null
          created_at: string
          email: string
          id: string
          message: string | null
          name: string
          notes: string | null
          phone: string | null
          sms_opt_in: boolean
          source: string
          status: string
          workshop_weeks: number[]
        }
        ComputedFields: never
        Insert: {
          business?: string | null
          created_at?: string
          email: string
          id?: string
          message?: string | null
          name: string
          notes?: string | null
          phone?: string | null
          sms_opt_in?: boolean
          source?: string
          status?: string
          workshop_weeks?: number[]
        }
        Update: {
          business?: string | null
          created_at?: string
          email?: string
          id?: string
          message?: string | null
          name?: string
          notes?: string | null
          phone?: string | null
          sms_opt_in?: boolean
          source?: string
          status?: string
          workshop_weeks?: number[]
        }
        Relationships: []
      }
      island_dms: {
        Row: {
          body: string
          created_at: string
          from_kind: string
          from_name: string
          from_ref: string
          id: string
          thread_key: string
          to_kind: string
          to_ref: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          from_kind: string
          from_name: string
          from_ref: string
          id?: string
          thread_key: string
          to_kind: string
          to_ref: string
        }
        Update: {
          body?: string
          created_at?: string
          from_kind?: string
          from_name?: string
          from_ref?: string
          id?: string
          thread_key?: string
          to_kind?: string
          to_ref?: string
        }
        Relationships: []
      }
      island_spawns: {
        Row: {
          color: string
          created_at: string
          id: string
          kind: string
          label: string | null
          model_url: string | null
          pos_x: number
          pos_y: number
          pos_z: number
          rot_y: number
          scale: number
          thumbnail_url: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          kind: string
          label?: string | null
          model_url?: string | null
          pos_x?: number
          pos_y?: number
          pos_z?: number
          rot_y?: number
          scale?: number
          thumbnail_url?: string | null
          user_id: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          kind?: string
          label?: string | null
          model_url?: string | null
          pos_x?: number
          pos_y?: number
          pos_z?: number
          rot_y?: number
          scale?: number
          thumbnail_url?: string | null
          user_id?: string
        }
        Relationships: []
      }
      magic_link_tokens: {
        Row: {
          community_id: string
          created_at: string
          expires_at: string
          id: string
          token: string
          used: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          created_at?: string
          expires_at: string
          id?: string
          token: string
          used?: boolean
          user_id: string
        }
        Update: {
          community_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          token?: string
          used?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "magic_link_tokens_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "magic_link_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "magic_link_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      memories: {
        Row: {
          community_id: string | null
          content: string | null
          created_at: string
          created_by: string | null
          id: string
          metadata: Json | null
          tags: string[] | null
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          community_id?: string | null
          content?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: Json | null
          tags?: string[] | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          community_id?: string | null
          content?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: Json | null
          tags?: string[] | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "memories_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memories_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memories_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      messages: {
        Row: {
          attachments: Json | null
          chat_type: string | null
          community_id: string | null
          content: string
          conversation_id: string
          created_at: string
          id: string
          message_type: string | null
          metadata: Json | null
          reply_to_message_id: string | null
          sender_id: string | null
          sent_by: string | null
          topic_name: string | null
          universal_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attachments?: Json | null
          chat_type?: string | null
          community_id?: string | null
          content: string
          conversation_id?: string
          created_at?: string
          id?: string
          message_type?: string | null
          metadata?: Json | null
          reply_to_message_id?: string | null
          sender_id?: string | null
          sent_by?: string | null
          topic_name?: string | null
          universal_id?: string
          updated_at?: string
        }
        Update: {
          attachments?: Json | null
          chat_type?: string | null
          community_id?: string | null
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          message_type?: string | null
          metadata?: Json | null
          reply_to_message_id?: string | null
          sender_id?: string | null
          sent_by?: string | null
          topic_name?: string | null
          universal_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_reply_to_message_id_fkey"
            columns: ["reply_to_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      notes: {
        Row: {
          community_id: string
          content: string | null
          created_at: string
          created_by: string | null
          id: string
          is_pinned: boolean | null
          tags: string[] | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          content?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_pinned?: boolean | null
          tags?: string[] | null
          title?: string
          updated_at?: string
        }
        Update: {
          community_id?: string
          content?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_pinned?: boolean | null
          tags?: string[] | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      orders: {
        Row: {
          amount: number
          created_at: string
          currency: string
          email: string | null
          id: string
          product_name: string
          status: string
          stripe_payment_intent_id: string | null
          stripe_session_id: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          email?: string | null
          id?: string
          product_name: string
          status?: string
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          email?: string | null
          id?: string
          product_name?: string
          status?: string
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      partners: {
        Row: {
          amount_paid: number | null
          community_id: string
          contact_email: string | null
          contact_name: string | null
          contract_value: number | null
          created_at: string
          currency: string
          description: string | null
          display_order: number | null
          id: string
          is_active: boolean
          logo_url: string | null
          name: string
          notes: string | null
          partner_type: string
          payment_status: string
          residency_id: string | null
          updated_at: string
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number | null
          community_id: string
          contact_email?: string | null
          contact_name?: string | null
          contract_value?: number | null
          created_at?: string
          currency?: string
          description?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name: string
          notes?: string | null
          partner_type?: string
          payment_status?: string
          residency_id?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          amount_paid?: number | null
          community_id?: string
          contact_email?: string | null
          contact_name?: string | null
          contract_value?: number | null
          created_at?: string
          currency?: string
          description?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name?: string
          notes?: string | null
          partner_type?: string
          payment_status?: string
          residency_id?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partners_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partners_residency_id_fkey"
            columns: ["residency_id"]
            isOneToOne: false
            referencedRelation: "residencies"
            referencedColumns: ["id"]
          },
        ]
      }
      player_positions: {
        Row: {
          character_glb_url: string | null
          community_id: string
          created_at: string
          id: string
          is_active: boolean
          last_seen_at: string
          position_x: number
          position_y: number
          position_z: number
          rotation: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          character_glb_url?: string | null
          community_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          last_seen_at?: string
          position_x?: number
          position_y?: number
          position_z?: number
          rotation?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          character_glb_url?: string | null
          community_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          last_seen_at?: string
          position_x?: number
          position_y?: number
          position_z?: number
          rotation?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      product_roadmap: {
        Row: {
          category: string
          completed_at: string | null
          created_at: string
          description: string
          downvotes: number | null
          estimated_timeline: string | null
          icon: string | null
          id: string
          order_index: number | null
          priority: string
          status: string
          tags: string[] | null
          title: string
          updated_at: string
          upvotes: number | null
        }
        ComputedFields: never
        Insert: {
          category: string
          completed_at?: string | null
          created_at?: string
          description: string
          downvotes?: number | null
          estimated_timeline?: string | null
          icon?: string | null
          id?: string
          order_index?: number | null
          priority: string
          status?: string
          tags?: string[] | null
          title: string
          updated_at?: string
          upvotes?: number | null
        }
        Update: {
          category?: string
          completed_at?: string | null
          created_at?: string
          description?: string
          downvotes?: number | null
          estimated_timeline?: string | null
          icon?: string | null
          id?: string
          order_index?: number | null
          priority?: string
          status?: string
          tags?: string[] | null
          title?: string
          updated_at?: string
          upvotes?: number | null
        }
        Relationships: []
      }
      profile_claim_requests: {
        Row: {
          auth_user_id: string
          created_at: string
          expires_at: string
          id: string
          is_verified: boolean
          user_profile_id: string
          verification_code: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          created_at?: string
          expires_at?: string
          id?: string
          is_verified?: boolean
          user_profile_id: string
          verification_code: string
          verified_at?: string | null
        }
        Update: {
          auth_user_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          is_verified?: boolean
          user_profile_id?: string
          verification_code?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profile_claim_requests_user_profile_id_fkey"
            columns: ["user_profile_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_claim_requests_user_profile_id_fkey"
            columns: ["user_profile_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      projects: {
        Row: {
          community_id: string
          created_at: string
          created_by: string | null
          description: string | null
          display_order: number | null
          id: string
          image_url: string | null
          is_featured: boolean | null
          status: string | null
          tags: string[] | null
          title: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          image_url?: string | null
          is_featured?: boolean | null
          status?: string | null
          tags?: string[] | null
          title: string
          updated_at?: string
          url: string
        }
        Update: {
          community_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          image_url?: string | null
          is_featured?: boolean | null
          status?: string | null
          tags?: string[] | null
          title?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      registered_apps: {
        Row: {
          allowed_origins: string[] | null
          created_at: string | null
          description: string | null
          id: string
          is_active: boolean | null
          name: string
          owner_user_id: string | null
          redirect_uris: string[] | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          allowed_origins?: string[] | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          owner_user_id?: string | null
          redirect_uris?: string[] | null
          updated_at?: string | null
        }
        Update: {
          allowed_origins?: string[] | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          owner_user_id?: string | null
          redirect_uris?: string[] | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "registered_apps_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registered_apps_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      residencies: {
        Row: {
          background_image_url: string | null
          community_id: string | null
          country: string | null
          created_at: string
          currency: string | null
          description: string | null
          display_order: number | null
          end_date: string | null
          external_url: string | null
          gradient_from: string | null
          gradient_to: string | null
          id: string
          internal_path: string | null
          is_visible: boolean
          location: string
          name: string
          start_date: string | null
          status: string
          total_budget: number | null
          total_expenses: number | null
          total_revenue: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          background_image_url?: string | null
          community_id?: string | null
          country?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
          display_order?: number | null
          end_date?: string | null
          external_url?: string | null
          gradient_from?: string | null
          gradient_to?: string | null
          id?: string
          internal_path?: string | null
          is_visible?: boolean
          location: string
          name: string
          start_date?: string | null
          status?: string
          total_budget?: number | null
          total_expenses?: number | null
          total_revenue?: number | null
          updated_at?: string
        }
        Update: {
          background_image_url?: string | null
          community_id?: string | null
          country?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
          display_order?: number | null
          end_date?: string | null
          external_url?: string | null
          gradient_from?: string | null
          gradient_to?: string | null
          id?: string
          internal_path?: string | null
          is_visible?: boolean
          location?: string
          name?: string
          start_date?: string | null
          status?: string
          total_budget?: number | null
          total_expenses?: number | null
          total_revenue?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "residencies_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message: string
          recipient_phone: string
          sent_by: string | null
          status: string
          twilio_sid: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message: string
          recipient_phone: string
          sent_by?: string | null
          status: string
          twilio_sid?: string | null
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message?: string
          recipient_phone?: string
          sent_by?: string | null
          status?: string
          twilio_sid?: string | null
        }
        Relationships: []
      }
      sponsors: {
        Row: {
          company_name: string
          contact_name: string
          created_at: string
          email: string
          id: string
          message: string | null
          phone: string | null
          sponsorship_level: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_name: string
          contact_name: string
          created_at?: string
          email: string
          id?: string
          message?: string | null
          phone?: string | null
          sponsorship_level?: string | null
          updated_at?: string
        }
        Update: {
          company_name?: string
          contact_name?: string
          created_at?: string
          email?: string
          id?: string
          message?: string | null
          phone?: string | null
          sponsorship_level?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      suppressed_phones: {
        Row: {
          created_at: string
          metadata: Json | null
          phone: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          metadata?: Json | null
          phone: string
          reason?: string
        }
        Update: {
          created_at?: string
          metadata?: Json | null
          phone?: string
          reason?: string
        }
        Relationships: []
      }
      survey_responses: {
        Row: {
          business_name: string | null
          contact_email: string | null
          contact_name: string | null
          created_at: string
          id: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          business_name?: string | null
          contact_email?: string | null
          contact_name?: string | null
          created_at?: string
          id?: string
          payload: NonNullable<Json>
        }
        Update: {
          business_name?: string | null
          contact_email?: string | null
          contact_name?: string | null
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      telegram_bots: {
        Row: {
          bot_name: string | null
          bot_token: string
          bot_username: string
          community_id: string
          created_at: string
          id: string
          is_active: boolean
          last_activity_at: string | null
          metadata: Json | null
          updated_at: string
          user_id: string
          webhook_url: string | null
        }
        ComputedFields: never
        Insert: {
          bot_name?: string | null
          bot_token: string
          bot_username: string
          community_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          last_activity_at?: string | null
          metadata?: Json | null
          updated_at?: string
          user_id: string
          webhook_url?: string | null
        }
        Update: {
          bot_name?: string | null
          bot_token?: string
          bot_username?: string
          community_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          last_activity_at?: string | null
          metadata?: Json | null
          updated_at?: string
          user_id?: string
          webhook_url?: string | null
        }
        Relationships: []
      }
      telegram_chat_sessions: {
        Row: {
          bot_id: string
          community_id: string
          created_at: string
          id: string
          is_active: boolean | null
          last_message_at: string | null
          last_outreach_at: string | null
          message_count: number | null
          metadata: Json | null
          proactive_outreach_enabled: boolean | null
          telegram_chat_id: number
          telegram_first_name: string | null
          telegram_last_name: string | null
          telegram_user_id: number | null
          telegram_username: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bot_id: string
          community_id: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          last_message_at?: string | null
          last_outreach_at?: string | null
          message_count?: number | null
          metadata?: Json | null
          proactive_outreach_enabled?: boolean | null
          telegram_chat_id: number
          telegram_first_name?: string | null
          telegram_last_name?: string | null
          telegram_user_id?: number | null
          telegram_username?: string | null
          updated_at?: string
        }
        Update: {
          bot_id?: string
          community_id?: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          last_message_at?: string | null
          last_outreach_at?: string | null
          message_count?: number | null
          metadata?: Json | null
          proactive_outreach_enabled?: boolean | null
          telegram_chat_id?: number
          telegram_first_name?: string | null
          telegram_last_name?: string | null
          telegram_user_id?: number | null
          telegram_username?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "telegram_chat_sessions_bot_id_fkey"
            columns: ["bot_id"]
            isOneToOne: false
            referencedRelation: "telegram_bots"
            referencedColumns: ["id"]
          },
        ]
      }
      telegram_dm_settings: {
        Row: {
          created_at: string
          disabled_at: string | null
          display_name: string | null
          enabled: boolean
          enabled_at: string | null
          enabled_by: string | null
          mode: string
          notes: string | null
          telegram_user_id: number
          telegram_username: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          disabled_at?: string | null
          display_name?: string | null
          enabled?: boolean
          enabled_at?: string | null
          enabled_by?: string | null
          mode?: string
          notes?: string | null
          telegram_user_id: number
          telegram_username?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          disabled_at?: string | null
          display_name?: string | null
          enabled?: boolean
          enabled_at?: string | null
          enabled_by?: string | null
          mode?: string
          notes?: string | null
          telegram_user_id?: number
          telegram_username?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      telegram_group_settings: {
        Row: {
          added_at: string
          bot_username: string
          chat_id: number
          chat_title: string | null
          disabled_at: string | null
          enabled: boolean
          enabled_at: string | null
          enabled_by: string | null
          mode: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          bot_username?: string
          chat_id: number
          chat_title?: string | null
          disabled_at?: string | null
          enabled?: boolean
          enabled_at?: string | null
          enabled_by?: string | null
          mode?: string
        }
        Update: {
          added_at?: string
          bot_username?: string
          chat_id?: number
          chat_title?: string | null
          disabled_at?: string | null
          enabled?: boolean
          enabled_at?: string | null
          enabled_by?: string | null
          mode?: string
        }
        Relationships: []
      }
      telegram_processed_updates: {
        Row: {
          processed_at: string
          update_id: number
        }
        ComputedFields: never
        Insert: {
          processed_at?: string
          update_id: number
        }
        Update: {
          processed_at?: string
          update_id?: number
        }
        Relationships: []
      }
      ugc_reports: {
        Row: {
          content: string | null
          created_at: string
          id: string
          kind: string
          notes: string | null
          path: string | null
          reason: string | null
          reporter_device: string | null
          reporter_user: string | null
          status: string
          target_id: string | null
          target_name: string | null
          world: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          created_at?: string
          id?: string
          kind: string
          notes?: string | null
          path?: string | null
          reason?: string | null
          reporter_device?: string | null
          reporter_user?: string | null
          status?: string
          target_id?: string | null
          target_name?: string | null
          world?: string | null
        }
        Update: {
          content?: string | null
          created_at?: string
          id?: string
          kind?: string
          notes?: string | null
          path?: string | null
          reason?: string | null
          reporter_device?: string | null
          reporter_user?: string | null
          status?: string
          target_id?: string | null
          target_name?: string | null
          world?: string | null
        }
        Relationships: []
      }
      universe_requests: {
        Row: {
          author: string | null
          created_at: string
          id: string
          owner_ref: string | null
          source: string
          status: string
          text: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          created_at?: string
          id?: string
          owner_ref?: string | null
          source?: string
          status?: string
          text: string
        }
        Update: {
          author?: string | null
          created_at?: string
          id?: string
          owner_ref?: string | null
          source?: string
          status?: string
          text?: string
        }
        Relationships: []
      }
      user_embeddings: {
        Row: {
          bio_embedding: string | null
          bio_text: string | null
          combined_embedding: string | null
          created_at: string
          id: string
          interests_embedding: string | null
          interests_text: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bio_embedding?: string | null
          bio_text?: string | null
          combined_embedding?: string | null
          created_at?: string
          id?: string
          interests_embedding?: string | null
          interests_text?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          bio_embedding?: string | null
          bio_text?: string | null
          combined_embedding?: string | null
          created_at?: string
          id?: string
          interests_embedding?: string | null
          interests_text?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_embeddings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_embeddings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      user_locations: {
        Row: {
          accuracy_m: number | null
          created_at: string
          expires_at: string | null
          heading: number | null
          id: string
          lat: number | null
          lng: number | null
          sharing_mode: Database["public"]["Enums"]["location_sharing_mode"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accuracy_m?: number | null
          created_at?: string
          expires_at?: string | null
          heading?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          sharing_mode?: Database["public"]["Enums"]["location_sharing_mode"]
          updated_at?: string
          user_id: string
        }
        Update: {
          accuracy_m?: number | null
          created_at?: string
          expires_at?: string | null
          heading?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          sharing_mode?: Database["public"]["Enums"]["location_sharing_mode"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_locations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_locations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          app_order: NonNullable<Json>
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_order?: NonNullable<Json>
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          app_order?: NonNullable<Json>
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      users: {
        Row: {
          auth_user_id: string | null
          avatar_url: string | null
          bio: string | null
          created_at: string
          email: string | null
          headline: string | null
          id: string
          instagram_handle: string | null
          intentions: string | null
          interests_skills: string[] | null
          is_claimed: boolean | null
          is_vibe_resident: boolean
          name: string | null
          original_item_id: number | null
          phone_number: string | null
          phone_verified: boolean | null
          profile_picture_url: string | null
          source_url: string | null
          telegram_photo_url: string | null
          telegram_user_id: number | null
          telegram_username: string | null
          twitter_handle: string | null
          universal_id: string
          updated_at: string
          username: string | null
          vibe_resident_at: string | null
          vibecoin_balance: number
          wallet_address: string | null
          wallet_connected_at: string | null
          wallet_provider: string | null
          world_id_nullifier_hash: string | null
          world_id_verified: boolean | null
          world_id_verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          auth_user_id?: string | null
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          email?: string | null
          headline?: string | null
          id?: string
          instagram_handle?: string | null
          intentions?: string | null
          interests_skills?: string[] | null
          is_claimed?: boolean | null
          is_vibe_resident?: boolean
          name?: string | null
          original_item_id?: number | null
          phone_number?: string | null
          phone_verified?: boolean | null
          profile_picture_url?: string | null
          source_url?: string | null
          telegram_photo_url?: string | null
          telegram_user_id?: number | null
          telegram_username?: string | null
          twitter_handle?: string | null
          universal_id: string
          updated_at?: string
          username?: string | null
          vibe_resident_at?: string | null
          vibecoin_balance?: number
          wallet_address?: string | null
          wallet_connected_at?: string | null
          wallet_provider?: string | null
          world_id_nullifier_hash?: string | null
          world_id_verified?: boolean | null
          world_id_verified_at?: string | null
        }
        Update: {
          auth_user_id?: string | null
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          email?: string | null
          headline?: string | null
          id?: string
          instagram_handle?: string | null
          intentions?: string | null
          interests_skills?: string[] | null
          is_claimed?: boolean | null
          is_vibe_resident?: boolean
          name?: string | null
          original_item_id?: number | null
          phone_number?: string | null
          phone_verified?: boolean | null
          profile_picture_url?: string | null
          source_url?: string | null
          telegram_photo_url?: string | null
          telegram_user_id?: number | null
          telegram_username?: string | null
          twitter_handle?: string | null
          universal_id?: string
          updated_at?: string
          username?: string | null
          vibe_resident_at?: string | null
          vibecoin_balance?: number
          wallet_address?: string | null
          wallet_connected_at?: string | null
          wallet_provider?: string | null
          world_id_nullifier_hash?: string | null
          world_id_verified?: boolean | null
          world_id_verified_at?: string | null
        }
        Relationships: []
      }
      vibe_apartments: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          id: string
          key_hash: string
          name: string
          owner_user: string | null
          updated_at: string
          visits: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: NonNullable<Json>
          id: string
          key_hash: string
          name?: string
          owner_user?: string | null
          updated_at?: string
          visits?: number
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          key_hash?: string
          name?: string
          owner_user?: string | null
          updated_at?: string
          visits?: number
        }
        Relationships: []
      }
      vibe_balances: {
        Row: {
          balance: number
          owner_kind: string
          owner_ref: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          owner_kind: string
          owner_ref: string
          updated_at?: string
        }
        Update: {
          balance?: number
          owner_kind?: string
          owner_ref?: string
          updated_at?: string
        }
        Relationships: []
      }
      vibe_builders: {
        Row: {
          added_by: string | null
          created_at: string
          email: string | null
          name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          email?: string | null
          name?: string | null
          user_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          email?: string | null
          name?: string | null
          user_id?: string
        }
        Relationships: []
      }
      vibe_builds: {
        Row: {
          branch: string
          created_at: string
          head_sha: string | null
          id: string
          mode: string
          prompt: string
          requested_by: string | null
          requester_name: string | null
          route: string | null
          run_id: number | null
          run_url: string | null
          scope: string
          ship: boolean
          status: string
          summary: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch: string
          created_at?: string
          head_sha?: string | null
          id?: string
          mode?: string
          prompt: string
          requested_by?: string | null
          requester_name?: string | null
          route?: string | null
          run_id?: number | null
          run_url?: string | null
          scope?: string
          ship?: boolean
          status?: string
          summary?: string | null
          updated_at?: string
        }
        Update: {
          branch?: string
          created_at?: string
          head_sha?: string | null
          id?: string
          mode?: string
          prompt?: string
          requested_by?: string | null
          requester_name?: string | null
          route?: string | null
          run_id?: number | null
          run_url?: string | null
          scope?: string
          ship?: boolean
          status?: string
          summary?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      vibe_daily_counts: {
        Row: {
          day: string
          event: string
          n: number
          world_key: string
        }
        ComputedFields: never
        Insert: {
          day: string
          event: string
          n?: number
          world_key: string
        }
        Update: {
          day?: string
          event?: string
          n?: number
          world_key?: string
        }
        Relationships: []
      }
      vibe_daily_reports: {
        Row: {
          created_at: string
          day: string
          model: string | null
          summary: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          model?: string | null
          summary: string
        }
        Update: {
          created_at?: string
          day?: string
          model?: string | null
          summary?: string
        }
        Relationships: []
      }
      vibe_dream_worlds: {
        Row: {
          caption: string | null
          collider_path: string | null
          created_at: string
          device_id: string | null
          error: string | null
          id: string
          ip: string | null
          model: string
          name: string
          operation_id: string | null
          prompt: string
          prompt_key: string
          splat_path: string | null
          status: string
          thumb_path: string | null
          updated_at: string
          world_id: string | null
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          collider_path?: string | null
          created_at?: string
          device_id?: string | null
          error?: string | null
          id?: string
          ip?: string | null
          model?: string
          name?: string
          operation_id?: string | null
          prompt: string
          prompt_key: string
          splat_path?: string | null
          status?: string
          thumb_path?: string | null
          updated_at?: string
          world_id?: string | null
        }
        Update: {
          caption?: string | null
          collider_path?: string | null
          created_at?: string
          device_id?: string | null
          error?: string | null
          id?: string
          ip?: string | null
          model?: string
          name?: string
          operation_id?: string | null
          prompt?: string
          prompt_key?: string
          splat_path?: string | null
          status?: string
          thumb_path?: string | null
          updated_at?: string
          world_id?: string | null
        }
        Relationships: []
      }
      vibe_drops: {
        Row: {
          address: string
          amount_wei: number
          created_at: string
          error: string | null
          sent_at: string | null
          status: string
          tx_hash: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          amount_wei: number
          created_at?: string
          error?: string | null
          sent_at?: string | null
          status?: string
          tx_hash?: string | null
        }
        Update: {
          address?: string
          amount_wei?: number
          created_at?: string
          error?: string | null
          sent_at?: string | null
          status?: string
          tx_hash?: string | null
        }
        Relationships: []
      }
      vibe_guest_claims: {
        Row: {
          account_ref: string
          amount: number
          claimed_at: string
          guest_ref: string
          items_moved: number
        }
        ComputedFields: never
        Insert: {
          account_ref: string
          amount?: number
          claimed_at?: string
          guest_ref: string
          items_moved?: number
        }
        Update: {
          account_ref?: string
          amount?: number
          claimed_at?: string
          guest_ref?: string
          items_moved?: number
        }
        Relationships: []
      }
      vibe_inventory: {
        Row: {
          acquired_at: string
          cosmetic_key: string | null
          id: string
          item_key: string
          item_title: string
          owner_kind: string
          owner_ref: string
          source_agent_id: string | null
        }
        ComputedFields: never
        Insert: {
          acquired_at?: string
          cosmetic_key?: string | null
          id?: string
          item_key: string
          item_title: string
          owner_kind: string
          owner_ref: string
          source_agent_id?: string | null
        }
        Update: {
          acquired_at?: string
          cosmetic_key?: string | null
          id?: string
          item_key?: string
          item_title?: string
          owner_kind?: string
          owner_ref?: string
          source_agent_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vibe_inventory_source_agent_id_fkey"
            columns: ["source_agent_id"]
            isOneToOne: false
            referencedRelation: "world_agents"
            referencedColumns: ["id"]
          },
        ]
      }
      vibe_invite_claims: {
        Row: {
          amount: number
          claimed_at: string
          code: string
          owner_ref: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          claimed_at?: string
          code: string
          owner_ref: string
        }
        Update: {
          amount?: number
          claimed_at?: string
          code?: string
          owner_ref?: string
        }
        Relationships: [
          {
            foreignKeyName: "vibe_invite_claims_code_fkey"
            columns: ["code"]
            isOneToOne: false
            referencedRelation: "vibe_invites"
            referencedColumns: ["code"]
          },
        ]
      }
      vibe_invites: {
        Row: {
          claims: number
          code: string
          created_at: string
          expires_at: string | null
          grant_amount: number
          max_claims: number
          note: string | null
        }
        ComputedFields: never
        Insert: {
          claims?: number
          code: string
          created_at?: string
          expires_at?: string | null
          grant_amount?: number
          max_claims?: number
          note?: string | null
        }
        Update: {
          claims?: number
          code?: string
          created_at?: string
          expires_at?: string | null
          grant_amount?: number
          max_claims?: number
          note?: string | null
        }
        Relationships: []
      }
      vibe_ledger: {
        Row: {
          amount: number
          created_at: string
          from_kind: string | null
          from_ref: string | null
          id: string
          memo: string | null
          reason: string
          to_kind: string | null
          to_ref: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          from_kind?: string | null
          from_ref?: string | null
          id?: string
          memo?: string | null
          reason?: string
          to_kind?: string | null
          to_ref?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          from_kind?: string | null
          from_ref?: string | null
          id?: string
          memo?: string | null
          reason?: string
          to_kind?: string | null
          to_ref?: string | null
        }
        Relationships: []
      }
      vibe_loadout: {
        Row: {
          char_id: string
          flame: string
          hat: string
          jetpack: string
          owner_kind: string
          owner_ref: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          char_id?: string
          flame?: string
          hat?: string
          jetpack?: string
          owner_kind: string
          owner_ref: string
          updated_at?: string
        }
        Update: {
          char_id?: string
          flame?: string
          hat?: string
          jetpack?: string
          owner_kind?: string
          owner_ref?: string
          updated_at?: string
        }
        Relationships: []
      }
      vibe_magician_screen: {
        Row: {
          chars: number
          code: string | null
          created_at: string
          device_id: string
          id: number
          ip: string | null
          model: string
          request: string
        }
        ComputedFields: never
        Insert: {
          chars?: number
          code?: string | null
          created_at?: string
          device_id: string
          id?: number
          ip?: string | null
          model?: string
          request?: string
        }
        Update: {
          chars?: number
          code?: string | null
          created_at?: string
          device_id?: string
          id?: number
          ip?: string | null
          model?: string
          request?: string
        }
        Relationships: []
      }
      vibe_magician_supporters: {
        Row: {
          amount_cents: number | null
          created_at: string
          device_id: string | null
          id: string
          message: string
          name: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number | null
          created_at?: string
          device_id?: string | null
          id?: string
          message?: string
          name: string
          verified?: boolean
        }
        Update: {
          amount_cents?: number | null
          created_at?: string
          device_id?: string | null
          id?: string
          message?: string
          name?: string
          verified?: boolean
        }
        Relationships: []
      }
      vibe_magician_usage: {
        Row: {
          created_at: string
          device_id: string
          last_ip: string | null
          seconds_granted: number
          seconds_used: number
          session_last_seen_at: string | null
          session_started_at: string | null
          sessions: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_id: string
          last_ip?: string | null
          seconds_granted?: number
          seconds_used?: number
          session_last_seen_at?: string | null
          session_started_at?: string | null
          sessions?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          device_id?: string
          last_ip?: string | null
          seconds_granted?: number
          seconds_used?: number
          session_last_seen_at?: string | null
          session_started_at?: string | null
          sessions?: number
          updated_at?: string
        }
        Relationships: []
      }
      vibe_portal_games: {
        Row: {
          active: boolean
          author: string | null
          author_url: string | null
          cover_url: string | null
          created_at: string
          daily_budget: number
          embed_url: string
          entry_path: string | null
          max_award: number
          mirror_prefix: string | null
          mirrored_at: string | null
          note: string | null
          origin: string
          player_daily: number
          repo: string | null
          repo_ref: string | null
          repo_sha: string | null
          session_budget: number
          slug: string
          source_kind: string
          submission_id: string | null
          tagline: string | null
          title: string
          uses_sdk: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          author?: string | null
          author_url?: string | null
          cover_url?: string | null
          created_at?: string
          daily_budget?: number
          embed_url: string
          entry_path?: string | null
          max_award?: number
          mirror_prefix?: string | null
          mirrored_at?: string | null
          note?: string | null
          origin: string
          player_daily?: number
          repo?: string | null
          repo_ref?: string | null
          repo_sha?: string | null
          session_budget?: number
          slug: string
          source_kind?: string
          submission_id?: string | null
          tagline?: string | null
          title: string
          uses_sdk?: boolean
        }
        Update: {
          active?: boolean
          author?: string | null
          author_url?: string | null
          cover_url?: string | null
          created_at?: string
          daily_budget?: number
          embed_url?: string
          entry_path?: string | null
          max_award?: number
          mirror_prefix?: string | null
          mirrored_at?: string | null
          note?: string | null
          origin?: string
          player_daily?: number
          repo?: string | null
          repo_ref?: string | null
          repo_sha?: string | null
          session_budget?: number
          slug?: string
          source_kind?: string
          submission_id?: string | null
          tagline?: string | null
          title?: string
          uses_sdk?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "vibe_portal_games_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "vibe_portal_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      vibe_portal_sessions: {
        Row: {
          awarded: number
          awards: number
          closed_at: string | null
          day: string
          id: string
          last_award_at: string | null
          opened_at: string
          owner_kind: string
          owner_ref: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          awarded?: number
          awards?: number
          closed_at?: string | null
          day?: string
          id?: string
          last_award_at?: string | null
          opened_at?: string
          owner_kind?: string
          owner_ref: string
          slug: string
        }
        Update: {
          awarded?: number
          awards?: number
          closed_at?: string | null
          day?: string
          id?: string
          last_award_at?: string | null
          opened_at?: string
          owner_kind?: string
          owner_ref?: string
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "vibe_portal_sessions_slug_fkey"
            columns: ["slug"]
            isOneToOne: false
            referencedRelation: "vibe_portal_games"
            referencedColumns: ["slug"]
          },
        ]
      }
      vibe_portal_submissions: {
        Row: {
          author: string | null
          author_url: string | null
          cover_url: string | null
          created_at: string
          daily_budget: number | null
          embed_url: string | null
          entry_path: string | null
          file_count: number | null
          id: string
          kind: string
          license: string | null
          max_award: number | null
          origin: string | null
          player_daily: number | null
          repo: string | null
          repo_ref: string | null
          repo_sha: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          session_budget: number | null
          slug: string | null
          status: string
          status_note: string | null
          submitted_url: string
          submitter_id: string | null
          submitter_label: string | null
          tagline: string | null
          title: string | null
          total_bytes: number | null
          uses_sdk: boolean
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          author_url?: string | null
          cover_url?: string | null
          created_at?: string
          daily_budget?: number | null
          embed_url?: string | null
          entry_path?: string | null
          file_count?: number | null
          id?: string
          kind: string
          license?: string | null
          max_award?: number | null
          origin?: string | null
          player_daily?: number | null
          repo?: string | null
          repo_ref?: string | null
          repo_sha?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          session_budget?: number | null
          slug?: string | null
          status?: string
          status_note?: string | null
          submitted_url: string
          submitter_id?: string | null
          submitter_label?: string | null
          tagline?: string | null
          title?: string | null
          total_bytes?: number | null
          uses_sdk?: boolean
        }
        Update: {
          author?: string | null
          author_url?: string | null
          cover_url?: string | null
          created_at?: string
          daily_budget?: number | null
          embed_url?: string | null
          entry_path?: string | null
          file_count?: number | null
          id?: string
          kind?: string
          license?: string | null
          max_award?: number | null
          origin?: string | null
          player_daily?: number | null
          repo?: string | null
          repo_ref?: string | null
          repo_sha?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          session_budget?: number | null
          slug?: string | null
          status?: string
          status_note?: string | null
          submitted_url?: string
          submitter_id?: string | null
          submitter_label?: string | null
          tagline?: string | null
          title?: string | null
          total_bytes?: number | null
          uses_sdk?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "vibe_portal_submissions_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vibe_portal_submissions_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vibe_portal_submissions_submitter_id_fkey"
            columns: ["submitter_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vibe_portal_submissions_submitter_id_fkey"
            columns: ["submitter_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      vibe_price_cache: {
        Row: {
          fetched_at: string
          price_usd: number
          symbol: string
        }
        ComputedFields: never
        Insert: {
          fetched_at?: string
          price_usd: number
          symbol: string
        }
        Update: {
          fetched_at?: string
          price_usd?: number
          symbol?: string
        }
        Relationships: []
      }
      vibe_round_entries: {
        Row: {
          best_score: number
          display_name: string | null
          entered_at: string
          owner_kind: string
          owner_ref: string
          plays: number
          round_id: string
          staked: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          best_score?: number
          display_name?: string | null
          entered_at?: string
          owner_kind?: string
          owner_ref: string
          plays?: number
          round_id: string
          staked?: number
          updated_at?: string
        }
        Update: {
          best_score?: number
          display_name?: string | null
          entered_at?: string
          owner_kind?: string
          owner_ref?: string
          plays?: number
          round_id?: string
          staked?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vibe_round_entries_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "vibe_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      vibe_rounds: {
        Row: {
          closes_at: string
          game: string
          id: string
          opens_at: string
          payout: number | null
          seed: string
          settled_at: string | null
          stake: number
          status: string
          title: string
          winner_ref: string | null
        }
        ComputedFields: never
        Insert: {
          closes_at: string
          game?: string
          id?: string
          opens_at?: string
          payout?: number | null
          seed: string
          settled_at?: string | null
          stake?: number
          status?: string
          title?: string
          winner_ref?: string | null
        }
        Update: {
          closes_at?: string
          game?: string
          id?: string
          opens_at?: string
          payout?: number | null
          seed?: string
          settled_at?: string | null
          stake?: number
          status?: string
          title?: string
          winner_ref?: string | null
        }
        Relationships: []
      }
      vibe_rps_rounds: {
        Row: {
          commit_hash: string
          house_throw: string
          id: string
          nonce: string
          opened_at: string
          outcome: string | null
          owner_kind: string
          owner_ref: string
          payout: number
          payout_address: string | null
          player_throw: string | null
          settled_at: string | null
          stake: number
          vibe_price_usd: number | null
        }
        ComputedFields: never
        Insert: {
          commit_hash: string
          house_throw: string
          id?: string
          nonce: string
          opened_at?: string
          outcome?: string | null
          owner_kind?: string
          owner_ref: string
          payout?: number
          payout_address?: string | null
          player_throw?: string | null
          settled_at?: string | null
          stake: number
          vibe_price_usd?: number | null
        }
        Update: {
          commit_hash?: string
          house_throw?: string
          id?: string
          nonce?: string
          opened_at?: string
          outcome?: string | null
          owner_kind?: string
          owner_ref?: string
          payout?: number
          payout_address?: string | null
          player_throw?: string | null
          settled_at?: string | null
          stake?: number
          vibe_price_usd?: number | null
        }
        Relationships: []
      }
      vibe_spend: {
        Row: {
          day: string
          kind: string
          updated_at: string
          used: number
          who: string
        }
        ComputedFields: never
        Insert: {
          day?: string
          kind: string
          updated_at?: string
          used?: number
          who: string
        }
        Update: {
          day?: string
          kind?: string
          updated_at?: string
          used?: number
          who?: string
        }
        Relationships: []
      }
      vibe_times_issues: {
        Row: {
          created_at: string
          edition_date: string
          id: number
          issue: number
          model: string | null
          note: string | null
          payload: NonNullable<Json>
          published_at: string | null
          sources: NonNullable<Json>
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          edition_date: string
          id?: never
          issue: number
          model?: string | null
          note?: string | null
          payload?: NonNullable<Json>
          published_at?: string | null
          sources?: NonNullable<Json>
          status?: string
        }
        Update: {
          created_at?: string
          edition_date?: string
          id?: never
          issue?: number
          model?: string | null
          note?: string | null
          payload?: NonNullable<Json>
          published_at?: string | null
          sources?: NonNullable<Json>
          status?: string
        }
        Relationships: []
      }
      vibe_times_letters: {
        Row: {
          author: string
          body: string
          created_at: string
          id: number
          ip_hash: string | null
          printed_in: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          author: string
          body: string
          created_at?: string
          id?: never
          ip_hash?: string | null
          printed_in?: number | null
          status?: string
        }
        Update: {
          author?: string
          body?: string
          created_at?: string
          id?: never
          ip_hash?: string | null
          printed_in?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "vibe_times_letters_printed_in_fkey"
            columns: ["printed_in"]
            isOneToOne: false
            referencedRelation: "vibe_times_issues"
            referencedColumns: ["issue"]
          },
        ]
      }
      vibe_visits: {
        Row: {
          first_seen: string
          name: string | null
          owner_kind: string
          owner_ref: string
          paid: number
          world_key: string
        }
        ComputedFields: never
        Insert: {
          first_seen?: string
          name?: string | null
          owner_kind: string
          owner_ref: string
          paid?: number
          world_key: string
        }
        Update: {
          first_seen?: string
          name?: string | null
          owner_kind?: string
          owner_ref?: string
          paid?: number
          world_key?: string
        }
        Relationships: []
      }
      vibe_wallet_nonces: {
        Row: {
          address: string
          created_at: string
          expires_at: string
          message: string
          nonce: string
          origin: string | null
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          created_at?: string
          expires_at: string
          message: string
          nonce: string
          origin?: string | null
          used_at?: string | null
        }
        Update: {
          address?: string
          created_at?: string
          expires_at?: string
          message?: string
          nonce?: string
          origin?: string | null
          used_at?: string | null
        }
        Relationships: []
      }
      vibecoin_pickups: {
        Row: {
          collected_at: string | null
          collected_by: string | null
          community_id: string
          created_at: string
          id: string
          is_collected: boolean | null
          position_x: number
          position_y: number
          position_z: number
          respawn_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          collected_at?: string | null
          collected_by?: string | null
          community_id: string
          created_at?: string
          id?: string
          is_collected?: boolean | null
          position_x: number
          position_y: number
          position_z: number
          respawn_at?: string | null
          updated_at?: string
        }
        Update: {
          collected_at?: string | null
          collected_by?: string | null
          community_id?: string
          created_at?: string
          id?: string
          is_collected?: boolean | null
          position_x?: number
          position_y?: number
          position_z?: number
          respawn_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vibecoin_pickups_collected_by_fkey"
            columns: ["collected_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vibecoin_pickups_collected_by_fkey"
            columns: ["collected_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vibecoin_pickups_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      vibey_heartbeat: {
        Row: {
          id: string
          last_seen: string
        }
        ComputedFields: never
        Insert: {
          id: string
          last_seen?: string
        }
        Update: {
          id?: string
          last_seen?: string
        }
        Relationships: []
      }
      vibey_journal_entries: {
        Row: {
          body: string
          community_id: string
          created_at: string
          id: string
          message_count: number | null
          mood: string | null
          reflection_seed: Json | null
          source_summary: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          community_id: string
          created_at?: string
          id?: string
          message_count?: number | null
          mood?: string | null
          reflection_seed?: Json | null
          source_summary?: string | null
        }
        Update: {
          body?: string
          community_id?: string
          created_at?: string
          id?: string
          message_count?: number | null
          mood?: string | null
          reflection_seed?: Json | null
          source_summary?: string | null
        }
        Relationships: []
      }
      vibey_relationships: {
        Row: {
          agent_id: string
          community_id: string
          created_at: string
          display_name: string | null
          id: string
          interaction_count: number | null
          last_interaction_at: string | null
          last_scheduled_send_at: string | null
          relationship_notes: string | null
          schedule_cron: string | null
          schedule_enabled: boolean | null
          scheduled_message: string | null
          telegram_user_id: number | null
          telegram_username: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          community_id: string
          created_at?: string
          display_name?: string | null
          id?: string
          interaction_count?: number | null
          last_interaction_at?: string | null
          last_scheduled_send_at?: string | null
          relationship_notes?: string | null
          schedule_cron?: string | null
          schedule_enabled?: boolean | null
          scheduled_message?: string | null
          telegram_user_id?: number | null
          telegram_username?: string | null
          updated_at?: string
        }
        Update: {
          agent_id?: string
          community_id?: string
          created_at?: string
          display_name?: string | null
          id?: string
          interaction_count?: number | null
          last_interaction_at?: string | null
          last_scheduled_send_at?: string | null
          relationship_notes?: string | null
          schedule_cron?: string | null
          schedule_enabled?: boolean | null
          scheduled_message?: string | null
          telegram_user_id?: number | null
          telegram_username?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vibey_relationships_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vibey_relationships_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      vibey_research_log: {
        Row: {
          community_id: string
          error: string | null
          excerpt: string | null
          fetched_at: string
          id: string
          ok: boolean
          source_label: string
          summary: string
          title: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          error?: string | null
          excerpt?: string | null
          fetched_at?: string
          id?: string
          ok?: boolean
          source_label: string
          summary: string
          title?: string | null
          url: string
        }
        Update: {
          community_id?: string
          error?: string | null
          excerpt?: string | null
          fetched_at?: string
          id?: string
          ok?: boolean
          source_label?: string
          summary?: string
          title?: string | null
          url?: string
        }
        Relationships: []
      }
      vibey_seeds: {
        Row: {
          author_name: string | null
          author_user_id: string | null
          community_id: string
          consumed_at: string | null
          consumed_entry_id: string | null
          created_at: string
          id: string
          status: string
          text: string
        }
        ComputedFields: never
        Insert: {
          author_name?: string | null
          author_user_id?: string | null
          community_id: string
          consumed_at?: string | null
          consumed_entry_id?: string | null
          created_at?: string
          id?: string
          status?: string
          text: string
        }
        Update: {
          author_name?: string | null
          author_user_id?: string | null
          community_id?: string
          consumed_at?: string | null
          consumed_entry_id?: string | null
          created_at?: string
          id?: string
          status?: string
          text?: string
        }
        Relationships: []
      }
      vibey_soul_drafts: {
        Row: {
          agent_id: string | null
          community_id: string
          created_at: string
          diff_summary: string | null
          id: string
          proposed_addition: string | null
          proposed_replacement: string | null
          reasoning: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          source_entry_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          community_id: string
          created_at?: string
          diff_summary?: string | null
          id?: string
          proposed_addition?: string | null
          proposed_replacement?: string | null
          reasoning?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_entry_id?: string | null
          status?: string
        }
        Update: {
          agent_id?: string | null
          community_id?: string
          created_at?: string
          diff_summary?: string | null
          id?: string
          proposed_addition?: string | null
          proposed_replacement?: string | null
          reasoning?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_entry_id?: string | null
          status?: string
        }
        Relationships: []
      }
      vibey_telegram_inbox: {
        Row: {
          chat_id: number | null
          offline_replied_at: string | null
          payload: NonNullable<Json>
          processed_at: string | null
          received_at: string
          update_id: number
        }
        ComputedFields: never
        Insert: {
          chat_id?: number | null
          offline_replied_at?: string | null
          payload: NonNullable<Json>
          processed_at?: string | null
          received_at?: string
          update_id: number
        }
        Update: {
          chat_id?: number | null
          offline_replied_at?: string | null
          payload?: NonNullable<Json>
          processed_at?: string | null
          received_at?: string
          update_id?: number
        }
        Relationships: []
      }
      vibey_vents: {
        Row: {
          acknowledged_at: string | null
          context: string | null
          created_at: string
          delivered: boolean
          delivery_error: string | null
          id: string
          message: string
          source: string | null
          telegram_message_id: number | null
          urgency: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          context?: string | null
          created_at?: string
          delivered?: boolean
          delivery_error?: string | null
          id?: string
          message: string
          source?: string | null
          telegram_message_id?: number | null
          urgency: string
        }
        Update: {
          acknowledged_at?: string | null
          context?: string | null
          created_at?: string
          delivered?: boolean
          delivery_error?: string | null
          id?: string
          message?: string
          source?: string | null
          telegram_message_id?: number | null
          urgency?: string
        }
        Relationships: []
      }
      wc_bids: {
        Row: {
          away_pred: number
          created_at: string
          home_pred: number
          id: string
          match_id: string
          settled: boolean
          stake: number
          updated_at: string
          user_id: string
          won: boolean | null
        }
        ComputedFields: never
        Insert: {
          away_pred: number
          created_at?: string
          home_pred: number
          id?: string
          match_id: string
          settled?: boolean
          stake: number
          updated_at?: string
          user_id: string
          won?: boolean | null
        }
        Update: {
          away_pred?: number
          created_at?: string
          home_pred?: number
          id?: string
          match_id?: string
          settled?: boolean
          stake?: number
          updated_at?: string
          user_id?: string
          won?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "wc_bids_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wc_bids_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      wc_matches: {
        Row: {
          away_score: number | null
          away_team: string
          created_at: string
          home_score: number | null
          home_team: string
          id: string
          kickoff_at: string
          stage: string
          status: string
          updated_at: string
          venue: string | null
        }
        ComputedFields: never
        Insert: {
          away_score?: number | null
          away_team: string
          created_at?: string
          home_score?: number | null
          home_team: string
          id?: string
          kickoff_at: string
          stage?: string
          status?: string
          updated_at?: string
          venue?: string | null
        }
        Update: {
          away_score?: number | null
          away_team?: string
          created_at?: string
          home_score?: number | null
          home_team?: string
          id?: string
          kickoff_at?: string
          stage?: string
          status?: string
          updated_at?: string
          venue?: string | null
        }
        Relationships: []
      }
      wc_profiles: {
        Row: {
          balance: number
          created_at: string
          display_name_override: string | null
          favorite_team: string
          losses: number
          updated_at: string
          user_id: string
          wins: number
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          display_name_override?: string | null
          favorite_team: string
          losses?: number
          updated_at?: string
          user_id: string
          wins?: number
        }
        Update: {
          balance?: number
          created_at?: string
          display_name_override?: string | null
          favorite_team?: string
          losses?: number
          updated_at?: string
          user_id?: string
          wins?: number
        }
        Relationships: [
          {
            foreignKeyName: "wc_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wc_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      wc_results_ledger: {
        Row: {
          bid_id: string | null
          created_at: string
          delta: number
          id: string
          reason: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bid_id?: string | null
          created_at?: string
          delta: number
          id?: string
          reason: string
          user_id: string
        }
        Update: {
          bid_id?: string | null
          created_at?: string
          delta?: number
          id?: string
          reason?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wc_results_ledger_bid_id_fkey"
            columns: ["bid_id"]
            isOneToOne: false
            referencedRelation: "wc_bids"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wc_results_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wc_results_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      wizard_edits: {
        Row: {
          author: string | null
          created_at: string
          device_hash: string
          id: number
          model: string | null
          ops: NonNullable<Json>
          prompt: string | null
          reply: string | null
          tier: string | null
          undone: boolean
          world_id: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          created_at?: string
          device_hash: string
          id?: never
          model?: string | null
          ops?: NonNullable<Json>
          prompt?: string | null
          reply?: string | null
          tier?: string | null
          undone?: boolean
          world_id: string
        }
        Update: {
          author?: string | null
          created_at?: string
          device_hash?: string
          id?: never
          model?: string | null
          ops?: NonNullable<Json>
          prompt?: string | null
          reply?: string | null
          tier?: string | null
          undone?: boolean
          world_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wizard_edits_world_id_fkey"
            columns: ["world_id"]
            isOneToOne: false
            referencedRelation: "wizard_worlds"
            referencedColumns: ["id"]
          },
        ]
      }
      wizard_requests: {
        Row: {
          author: string | null
          created_at: string
          device_hash: string
          id: number
          model: string | null
          ms: number | null
          prompt: string | null
          reply: string | null
          tier: string | null
          verdict: string | null
          why: string | null
          world_id: string | null
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          created_at?: string
          device_hash: string
          id?: never
          model?: string | null
          ms?: number | null
          prompt?: string | null
          reply?: string | null
          tier?: string | null
          verdict?: string | null
          why?: string | null
          world_id?: string | null
        }
        Update: {
          author?: string | null
          created_at?: string
          device_hash?: string
          id?: never
          model?: string | null
          ms?: number | null
          prompt?: string | null
          reply?: string | null
          tier?: string | null
          verdict?: string | null
          why?: string | null
          world_id?: string | null
        }
        Relationships: []
      }
      wizard_worlds: {
        Row: {
          created_at: string
          id: string
          name: string
          owner_hash: string | null
          owner_name: string | null
          parent_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          name: string
          owner_hash?: string | null
          owner_name?: string | null
          parent_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          owner_hash?: string | null
          owner_name?: string | null
          parent_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wizard_worlds_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "wizard_worlds"
            referencedColumns: ["id"]
          },
        ]
      }
      workshops: {
        Row: {
          capacity: number
          cover_image_url: string | null
          created_at: string
          date_label: string
          id: string
          is_published: boolean
          live_demo: string | null
          prototype_build: string | null
          slug: string
          sort_order: number
          starts_at: string | null
          subtitle: string | null
          takeaway: string | null
          title: string
          tool: string | null
          updated_at: string
          week: number
          what_it_is: string | null
        }
        ComputedFields: never
        Insert: {
          capacity?: number
          cover_image_url?: string | null
          created_at?: string
          date_label: string
          id?: string
          is_published?: boolean
          live_demo?: string | null
          prototype_build?: string | null
          slug: string
          sort_order?: number
          starts_at?: string | null
          subtitle?: string | null
          takeaway?: string | null
          title: string
          tool?: string | null
          updated_at?: string
          week: number
          what_it_is?: string | null
        }
        Update: {
          capacity?: number
          cover_image_url?: string | null
          created_at?: string
          date_label?: string
          id?: string
          is_published?: boolean
          live_demo?: string | null
          prototype_build?: string | null
          slug?: string
          sort_order?: number
          starts_at?: string | null
          subtitle?: string | null
          takeaway?: string | null
          title?: string
          tool?: string | null
          updated_at?: string
          week?: number
          what_it_is?: string | null
        }
        Relationships: []
      }
      world_agents: {
        Row: {
          agent_key: string
          color: string
          created_at: string
          id: string
          last_seen_at: string
          metadata: NonNullable<Json>
          name: string
          owner_id: string | null
          prompt: string | null
          room_id: string
          status: string
          updated_at: string
          x: number
          y: number
        }
        ComputedFields: never
        Insert: {
          agent_key: string
          color?: string
          created_at?: string
          id?: string
          last_seen_at?: string
          metadata?: NonNullable<Json>
          name: string
          owner_id?: string | null
          prompt?: string | null
          room_id: string
          status?: string
          updated_at?: string
          x?: number
          y?: number
        }
        Update: {
          agent_key?: string
          color?: string
          created_at?: string
          id?: string
          last_seen_at?: string
          metadata?: NonNullable<Json>
          name?: string
          owner_id?: string | null
          prompt?: string | null
          room_id?: string
          status?: string
          updated_at?: string
          x?: number
          y?: number
        }
        Relationships: [
          {
            foreignKeyName: "world_agents_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "world_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      world_events: {
        Row: {
          actor_key: string | null
          actor_kind: string
          actor_name: string | null
          created_at: string
          id: string
          kind: string
          payload: NonNullable<Json>
          room_id: string
          target_key: string | null
          target_name: string | null
        }
        ComputedFields: never
        Insert: {
          actor_key?: string | null
          actor_kind?: string
          actor_name?: string | null
          created_at?: string
          id?: string
          kind: string
          payload?: NonNullable<Json>
          room_id: string
          target_key?: string | null
          target_name?: string | null
        }
        Update: {
          actor_key?: string | null
          actor_kind?: string
          actor_name?: string | null
          created_at?: string
          id?: string
          kind?: string
          payload?: NonNullable<Json>
          room_id?: string
          target_key?: string | null
          target_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "world_events_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "world_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      world_graffiti: {
        Row: {
          author_kind: string
          author_name: string
          color: string
          created_at: string
          id: string
          room_id: string
          text: string
        }
        ComputedFields: never
        Insert: {
          author_kind?: string
          author_name?: string
          color?: string
          created_at?: string
          id?: string
          room_id: string
          text: string
        }
        Update: {
          author_kind?: string
          author_name?: string
          color?: string
          created_at?: string
          id?: string
          room_id?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "world_graffiti_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "world_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      world_messages: {
        Row: {
          agent_id: string | null
          body: string
          created_at: string
          id: string
          kind: string
          mentions: string[]
          room_id: string
          speaker: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          body: string
          created_at?: string
          id?: string
          kind?: string
          mentions?: string[]
          room_id: string
          speaker: string
        }
        Update: {
          agent_id?: string | null
          body?: string
          created_at?: string
          id?: string
          kind?: string
          mentions?: string[]
          room_id?: string
          speaker?: string
        }
        Relationships: [
          {
            foreignKeyName: "world_messages_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "world_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "world_messages_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "world_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      world_objects: {
        Row: {
          community_id: string
          created_at: string
          created_by: string | null
          id: string
          object_type: string
          position: NonNullable<Json>
          properties: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          object_type: string
          position?: NonNullable<Json>
          properties?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          community_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          object_type?: string
          position?: NonNullable<Json>
          properties?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "world_objects_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "world_objects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "world_objects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      world_rooms: {
        Row: {
          created_at: string
          description: string | null
          height: number
          id: string
          name: string
          slug: string
          spawn_x: number
          spawn_y: number
          updated_at: string
          width: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          height?: number
          id: string
          name: string
          slug: string
          spawn_x?: number
          spawn_y?: number
          updated_at?: string
          width?: number
        }
        Update: {
          created_at?: string
          description?: string | null
          height?: number
          id?: string
          name?: string
          slug?: string
          spawn_x?: number
          spawn_y?: number
          updated_at?: string
          width?: number
        }
        Relationships: []
      }
      world_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      worlds: {
        Row: {
          blurb: string | null
          created_at: string
          creator_id: string | null
          github_url: string | null
          hero_model_url: string | null
          id: string
          is_featured: boolean
          name: string
          play_count: number
          preview_url: string | null
          route: string
          slug: string
          sort_order: number
          status: string
          tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blurb?: string | null
          created_at?: string
          creator_id?: string | null
          github_url?: string | null
          hero_model_url?: string | null
          id?: string
          is_featured?: boolean
          name: string
          play_count?: number
          preview_url?: string | null
          route: string
          slug: string
          sort_order?: number
          status?: string
          tags?: string[]
          updated_at?: string
        }
        Update: {
          blurb?: string | null
          created_at?: string
          creator_id?: string | null
          github_url?: string | null
          hero_model_url?: string | null
          id?: string
          is_featured?: boolean
          name?: string
          play_count?: number
          preview_url?: string | null
          route?: string
          slug?: string
          sort_order?: number
          status?: string
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "worlds_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "worlds_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
      x_mentions: {
        Row: {
          author_id: string | null
          author_username: string | null
          created_at_x: string | null
          fetched_at: string
          id: string
          in_reply_to_tweet_id: string | null
          replied_draft_id: string | null
          seen: boolean
          text: string
          tweet_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          author_username?: string | null
          created_at_x?: string | null
          fetched_at?: string
          id?: string
          in_reply_to_tweet_id?: string | null
          replied_draft_id?: string | null
          seen?: boolean
          text: string
          tweet_id: string
        }
        Update: {
          author_id?: string | null
          author_username?: string | null
          created_at_x?: string | null
          fetched_at?: string
          id?: string
          in_reply_to_tweet_id?: string | null
          replied_draft_id?: string | null
          seen?: boolean
          text?: string
          tweet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "x_mentions_replied_draft_id_fkey"
            columns: ["replied_draft_id"]
            isOneToOne: false
            referencedRelation: "x_post_drafts"
            referencedColumns: ["id"]
          },
        ]
      }
      x_post_drafts: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          automation_id: string | null
          created_at: string
          created_by: string | null
          error: string | null
          id: string
          posted_at: string | null
          posted_tweet_id: string | null
          reply_to_tweet_id: string | null
          source: string
          status: string
          text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          automation_id?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          id?: string
          posted_at?: string | null
          posted_tweet_id?: string | null
          reply_to_tweet_id?: string | null
          source?: string
          status?: string
          text: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          automation_id?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          id?: string
          posted_at?: string | null
          posted_tweet_id?: string | null
          reply_to_tweet_id?: string | null
          source?: string
          status?: string
          text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "x_post_drafts_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "x_post_drafts_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "x_post_drafts_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "automations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "x_post_drafts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "x_post_drafts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "wc_leaderboard"
            referencedColumns: ["user_id"]
          },
        ]
      }
    }
    Views: {
      conversations: {
        Row: {
          chat_type: string | null
          community_id: string | null
          conversation_id: string | null
          last_message_at: string | null
          message_count: number | null
          participant_count: number | null
          started_at: string | null
          topic_name: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "messages_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      orb_wishes_public: {
        Row: {
          author: string | null
          created_at: string | null
          status: string | null
          text: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      wc_leaderboard: {
        Row: {
          avatar_url: string | null
          balance: number | null
          display_name: string | null
          favorite_team: string | null
          losses: number | null
          user_id: string | null
          wins: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      _portal_call: { Args: { body: Json }; Returns: Json }
      admin_auto_merge_telegram_username_duplicates: {
        Args: { dry_run?: boolean }
        Returns: {
          merged_count: number
          primary_id: string
          tg_username: string
        }[]
      }
      admin_list_survey_responses: {
        Args: { _password: string }
        Returns: {
          business_name: string
          contact_email: string
          contact_name: string
          created_at: string
          id: string
          payload: Json
        }[]
      }
      admin_list_workshop_inquiries: {
        Args: { _password: string }
        Returns: {
          business: string
          created_at: string
          email: string
          id: string
          message: string
          name: string
          phone: string
          sms_opt_in: boolean
          status: string
          workshop_weeks: number[]
        }[]
      }
      admin_merge_user_pair: {
        Args: { loser_id: string; primary_id: string }
        Returns: undefined
      }
      admin_preview_telegram_username_duplicate_groups: {
        Args: Record<PropertyKey, never>
        Returns: {
          n: number
          rows: Json
          tg_username: string
        }[]
      }
      admin_set_inquiry_status: {
        Args: { _id: string; _password: string; _status: string }
        Returns: undefined
      }
      arcade_board: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          game: string
          initials: string
          score: number
        }[]
      }
      arcade_game_rule: {
        Args: { p_game: string }
        Returns: Record<string, unknown>
      }
      arcade_submit_score: {
        Args: { p_game: string; p_initials: string; p_score: number }
        Returns: boolean
      }
      auto_join_community_as_admin: {
        Args: { target_community_id: string }
        Returns: boolean
      }
      bump_world_play_count: { Args: { _world_id: string }; Returns: undefined }
      can_view_community_user: {
        Args: { target_user_id: string; viewer_auth_id: string }
        Returns: boolean
      }
      check_community_membership: {
        Args: { _auth_user_id: string; _community_id: string }
        Returns: boolean
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      ensure_unique_universal_id: {
        Args: { table_name: string }
        Returns: string
      }
      generate_universal_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_communities_for_daily_message: {
        Args: Record<PropertyKey, never>
        Returns: {
          community_id: string
          community_name: string
          daily_message_content: string
          telegram_bot_token: string
        }[]
      }
      get_communities_with_favorites: {
        Args: { limit_count?: number; user_auth_id?: string }
        Returns: {
          cover_image_url: string
          description: string
          game_design_sky_color: string
          id: string
          is_favorited: boolean
          name: string
        }[]
      }
      get_communities_with_member_count: {
        Args: {
          excluded_community_ids?: string[]
          limit_count?: number
          offset_count?: number
        }
        Returns: {
          cover_image_url: string
          description: string
          id: string
          invite_code: string
          member_count: number
          name: string
          privacy_level: string
        }[]
      }
      get_community_credentials: {
        Args: { _community_id: string }
        Returns: {
          telegram_bot_token: string
          webhook_api_key: string
        }[]
      }
      get_current_user_from_context: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_user_id_from_auth: { Args: { auth_user_id: string }; Returns: string }
      get_user_public_profile: {
        Args: { user_id_param: string }
        Returns: {
          avatar_url: string
          bio: string
          created_at: string
          headline: string
          id: string
          interests_skills: string[]
          name: string
          profile_picture_url: string
          username: string
        }[]
      }
      get_workshop_week_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          capacity: number
          registered_count: number
          seats_left: number
          slug: string
          title: string
          week: number
        }[]
      }
      has_role: { Args: { _role: string; _user_id: string }; Returns: boolean }
      invoke_process_email_queue: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_community_admin: {
        Args: { community_id_param: string; user_auth_id: string }
        Returns: boolean
      }
      is_community_member: {
        Args: { community_id_param: string; user_id_param: string }
        Returns: boolean
      }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      semantic_search_users: {
        Args: {
          excluded_user_id?: string
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          avatar_url: string
          bio: string
          interests_skills: string[]
          name: string
          similarity: number
          user_id: string
        }[]
      }
      verify_admin_password: { Args: { _password: string }; Returns: boolean }
      verify_api_key: {
        Args: { key_hash: string; key_prefix: string }
        Returns: {
          app_id: string
          app_name: string
          is_valid: boolean
          rate_limit: number
          scopes: Database["public"]["Enums"]["api_scope"][]
        }[]
      }
      vibe_apartment_save: {
        Args: { p_data: Json; p_id: string; p_key: string; p_name: string }
        Returns: boolean
      }
      vibe_count: {
        Args: { p_event: string; p_n?: number; p_world: string }
        Returns: undefined
      }
      vibe_magician_grant: {
        Args: { device: string; seconds: number }
        Returns: number
      }
      vibe_new_guest: { Args: Record<PropertyKey, never>; Returns: number }
      vibe_portal_award: {
        Args: { p_amount: number; p_reason?: string; p_session: string }
        Returns: Json
      }
      vibe_round_record_score: {
        Args: { p_owner_ref: string; p_round_id: string; p_score: number }
        Returns: {
          best_score: number
          plays: number
        }[]
      }
      vibe_spend_take: {
        Args: { _amount: number; _cap: number; _kind: string; _who: string }
        Returns: boolean
      }
      vibey_x_gate_ok: { Args: { k: string }; Returns: boolean }
      viewer_shares_community_with_user: {
        Args: { _other_user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      api_scope:
        | "read:users"
        | "write:users"
        | "read:profile"
        | "auth:login"
        | "auth:verify"
      app_role: "admin" | "moderator" | "member"
      location_sharing_mode: "off" | "precise" | "approximate"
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
    Enums: {
      api_scope: [
        "read:users",
        "write:users",
        "read:profile",
        "auth:login",
        "auth:verify",
      ],
      app_role: ["admin", "moderator", "member"],
      location_sharing_mode: ["off", "precise", "approximate"],
    },
  },
} as const
