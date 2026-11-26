<script setup lang="ts">
import type { CreateRequestBody } from "#shared/types/api";
import { priorities } from "#shared/utils/request-options";
import { apiErrorMessage } from "~/utils/api";
useHead({ title: "Новая заявка — WorkFlow" });
const { user } = useAuth();
const { data: catalogs, error: catalogError, refresh } = useCatalogs();
const { createRequest } = useRequestActions();
const form = reactive<CreateRequestBody>({
  title: "",
  description: "",
  category_id: "",
  priority: "medium",
  customer_id: "",
});
const busy = ref(false),
  error = ref("");
watch(
  catalogs,
  (data) => {
    if (!form.category_id) form.category_id = data?.categories[0]?.id ?? "";
    if (!form.customer_id) form.customer_id = data?.customers[0]?.id ?? "";
  },
  { immediate: true },
);
async function submit() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const { customer_id, ...body } = form;
    const request = await createRequest(
      user.value?.role === "Client" ? body : { ...body, customer_id },
    );
    await navigateTo(`/requests/${request.id}`);
  } catch (cause: unknown) {
    error.value = apiErrorMessage(cause);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div>
    <RequestsOverview /><AppModal
      :open="true"
      title="Новая заявка"
      @close="navigateTo('/requests')"
    >
      <form class="form-stack" @submit.prevent="submit">
        <p class="muted">Опишите проблему — оператор назначит исполнителя.</p>
        <label class="field"
          ><span>Название</span
          ><input
            v-model="form.title"
            aria-label="Название"
            required
            minlength="5"
            maxlength="120"
        /></label>
        <label v-if="user?.role !== 'Client'" class="field"
          ><span>Клиент</span
          ><select v-model="form.customer_id" aria-label="Клиент" required>
            <option
              v-for="item in catalogs?.customers"
              :key="item.id"
              :value="item.id"
            >
              {{ item.name }}
            </option>
          </select></label
        >
        <label class="field"
          ><span>Категория</span
          ><select v-model="form.category_id" aria-label="Категория" required>
            <option
              v-for="item in catalogs?.categories"
              :key="item.id"
              :value="item.id"
            >
              {{ item.name }}
            </option>
          </select></label
        >
        <label class="field"
          ><span>Описание</span
          ><textarea
            v-model="form.description"
            aria-label="Описание"
            required
            minlength="10"
            maxlength="3000"
            rows="5"
          />
        </label>
        <label class="field"
          ><span>Приоритет</span
          ><select v-model="form.priority" aria-label="Приоритет">
            <option
              v-for="item in priorities"
              :key="item.value"
              :value="item.value"
            >
              {{ item.label }}
            </option>
          </select></label
        >
        <p v-if="error || catalogError" class="form-error" role="alert">
          {{ error || apiErrorMessage(catalogError) }}
        </p>
        <button
          v-if="catalogError"
          type="button"
          class="button button-secondary align-start"
          @click="refresh()"
        >
          Повторить загрузку
        </button>
        <div class="modal-footer">
          <NuxtLink class="button button-secondary" to="/requests"
            >Отмена</NuxtLink
          ><button
            class="button button-primary"
            type="submit"
            :disabled="busy || !catalogs"
          >
            {{ busy ? "Создаём…" : "Создать заявку" }}
          </button>
        </div>
      </form></AppModal
    >
  </div>
</template>
