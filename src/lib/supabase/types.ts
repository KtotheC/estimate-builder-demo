export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type AppRole = "admin" | "estimator"
export type PriceBookStatus = "draft" | "active" | "archived"
export type ProjectStatus = "active" | "archived"
export type EstimateStatus = "draft" | "review" | "sent" | "closed" | "void"

type TableShape<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export type Database = {
  public: {
    Tables: {
      profiles: TableShape<{
        id: string
        email: string
        full_name: string | null
        role: AppRole
        created_at: string
        updated_at: string
      }>
      customers: TableShape<{
        id: string
        name: string
        billing_contact: string | null
        billing_email: string | null
        billing_address: string | null
        invoice_bill_to: string | null
        default_location: string | null
        notes: string | null
        created_at: string
        updated_at: string
      }>
      price_books: TableShape<{
        id: string
        customer_id: string
        name: string
        created_at: string
        updated_at: string
      }>
      price_book_versions: TableShape<{
        id: string
        price_book_id: string
        version_number: number
        status: PriceBookStatus
        effective_date: string | null
        notes: string | null
        rules: Json
        created_at: string
        updated_at: string
      }>
      role_rates: TableShape<{
        id: string
        price_book_version_id: string
        title: string
        category: string
        tr_rate: number
        os_rate: number
        sort_order: number
        created_at: string
        updated_at: string
      }>
      equipment_rates: TableShape<{
        id: string
        price_book_version_id: string
        name: string
        category: string
        unit_price: number
        sort_order: number
        asset_owner: "vendor" | "customer"
        created_at: string
        updated_at: string
      }>
      expense_policies: TableShape<{
        id: string
        price_book_version_id: string
        name: string
        basis: string
        rate: number
        sort_order: number
        created_at: string
        updated_at: string
      }>
      tax_policies: TableShape<{
        id: string
        price_book_version_id: string
        location_label: string | null
        bo_rate: number
        bo_labor: boolean
        bo_logistics: boolean
        bo_equipment: boolean
        bo_shipping: boolean
        equipment_tax_rate: number
        created_at: string
        updated_at: string
      }>
      rate_roles: TableShape<{
        id: string
        price_book_version_id: string
        role_key: string
        title: string
        group_name: string
        description: string | null
        sort_order: number
        created_at: string
        updated_at: string
      }>
      rate_service_codes: TableShape<{
        id: string
        price_book_version_id: string
        code: string
        label: string
        phase: string
        applies_to_staff: boolean
        sort_order: number
        created_at: string
        updated_at: string
      }>
      role_rate_matrix: TableShape<{
        id: string
        price_book_version_id: string
        role_id: string
        service_code_id: string
        fiscal_year: string
        market: string
        currency: string
        rate: number
        created_at: string
        updated_at: string
      }>
      projects: TableShape<{
        id: string
        /** Client-generated project id; the sync key. Unique per created_by. */
        client_project_id: string | null
        customer_id: string
        project_code: string | null
        name: string
        location: string | null
        market: string
        status: ProjectStatus
        start_date: string | null
        end_date: string | null
        client_vendor_id: string | null
        client_po_number: string | null
        external_project_id: number | null
        external_sync_status: "not_linked" | "creating" | "linked" | "error"
        external_sync_started_at: string | null
        external_synced_at: string | null
        external_sync_error: string | null
        created_by: string | null
        updated_by: string | null
        archived_at: string | null
        created_at: string
        updated_at: string
      }>
      estimates: TableShape<{
        id: string
        project_record_id: string | null
        customer_id: string
        price_book_version_id: string
        status: EstimateStatus
        option_name: string | null
        client_draft_id: string | null
        project_id: string | null
        project_name: string | null
        project_location: string | null
        start_date: string | null
        end_date: string | null
        quote_created: string | null
        estimate: Json
        pricing_snapshot: Json
        totals_snapshot: Json
        created_by: string | null
        updated_by: string | null
        sent_at: string | null
        closed_at: string | null
        created_at: string
        updated_at: string
      }>
      deleted_estimates: TableShape<{
        id: string
        client_draft_id: string
        created_by: string
        deleted_at: string
        created_at: string
      }>
      deleted_projects: TableShape<{
        id: string
        client_project_id: string
        created_by: string
        deleted_at: string
        created_at: string
      }>
      project_deletion_requests: TableShape<{
        id: string
        client_project_id: string
        project_id: string | null
        project_owner_id: string
        requested_by: string
        reason: string | null
        status: "pending" | "approved" | "rejected" | "cancelled"
        requested_at: string
        resolved_at: string | null
        resolved_by: string | null
        resolution_note: string | null
      }>
      deleted_project_backups: TableShape<{
        id: string
        client_project_id: string
        original_project_id: string
        project_owner_id: string
        request_id: string | null
        snapshot_version: number
        snapshot: Json | null
        status: "deleted" | "restored" | "purged"
        deleted_at: string
        deleted_by: string
        purge_after: string
        restored_at: string | null
        restored_by: string | null
        purged_at: string | null
        purged_by: string | null
      }>
      estimate_versions: TableShape<{
        id: string
        estimate_id: string
        version_number: number
        label: string | null
        status: EstimateStatus
        estimate_snapshot: Json
        pricing_snapshot: Json
        totals_snapshot: Json
        created_by: string | null
        created_at: string
      }>
    }
    Views: Record<string, never>
    Functions: {
      delete_estimate_with_tombstone: {
        Args: { input_client_draft_id: string }
        Returns: "deleted" | "absent" | "refused"
      }
      delete_project_with_tombstones: {
        Args: { input_client_project_id: string }
        Returns: "deleted" | "absent" | "refused"
      }
      request_project_deletion: {
        Args: { input_client_project_id: string; input_reason?: string | null }
        Returns: string
      }
      cancel_project_deletion: {
        Args: { input_request_id: string }
        Returns: "cancelled" | "absent" | "refused"
      }
      admin_approve_project_deletion: {
        Args: { input_request_id: string }
        Returns: string
      }
      admin_reject_project_deletion: {
        Args: { input_request_id: string; input_note: string | null }
        Returns: "rejected" | "absent" | "refused"
      }
      admin_restore_deleted_project: {
        Args: { input_backup_id: string }
        Returns: "restored" | "conflict" | "refused"
      }
      admin_purge_deleted_project: {
        Args: { input_backup_id: string }
        Returns: "purged" | "absent" | "refused"
      }
      admin_create_customer_with_initial_draft: {
        Args: { input: Json }
        Returns: string
      }
      admin_update_customer: {
        Args: { input: Json }
        Returns: string
      }
      admin_draft_price_book_from_active: {
        Args: { active_version_id: string; draft_name?: string | null }
        Returns: string
      }
      admin_save_price_book_draft: {
        Args: { input: Json }
        Returns: string
      }
      admin_publish_price_book_draft: {
        Args: { version_id: string }
        Returns: string
      }
      admin_unpublish_price_book_version: {
        Args: { version_id: string }
        Returns: string
      }
      admin_archive_price_book_version: {
        Args: { version_id: string }
        Returns: string
      }
      admin_restore_price_book_version: {
        Args: { version_id: string }
        Returns: string
      }
      admin_delete_price_book_version: {
        Args: { version_id: string }
        Returns: string
      }
    }
    Enums: {
      app_role: AppRole
      price_book_status: PriceBookStatus
      project_status: ProjectStatus
      estimate_status: EstimateStatus
    }
    CompositeTypes: Record<string, never>
  }
}
