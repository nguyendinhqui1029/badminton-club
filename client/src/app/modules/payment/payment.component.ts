import { transactionType } from './../../../../../server/src/constants/common.constants';
import { Component, inject, OnInit, signal, ViewChild } from '@angular/core';
import { TabViewChangeEvent, TabViewModule } from 'primeng/tabview';
import { PanelModule } from 'primeng/panel';
import { DropdownChangeEvent, DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { CommonOption } from '@app/models/common-option.model';
import { ButtonModule } from 'primeng/button';
import { PaymentCardComponent } from '@app/components/payment-card/payment-card.component';
import { PaymentCard, PaymentResponseValue } from '@app/models/payment.model';
import { CURRENT_USER_INIT, paymentStatus, paymentType, userRole } from '@app/constants/common.constant';
import { UserService } from '@app/services/user.service';
import { UserLoginResponse } from '@app/models/user.model';
import { TableModule } from 'primeng/table';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { ToastModule } from 'primeng/toast';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { LabelWrapperComponent } from '@app/components/label-wrapper/label-wrapper.component';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { UploadFileComponent } from '@app/components/upload-file/upload-file.component';
import { MultiSelectModule } from 'primeng/multiselect';
import { PaymentService } from '@app/services/payment.service';
import { ValidatorService } from '@app/services/validators.service';
import { MessageService } from 'primeng/api';
import { combineLatest, debounceTime, Subject } from 'rxjs';
import { CalendarModule } from 'primeng/calendar';
import { LoadingComponent } from '@app/components/loading/loading.component';

@Component({
  selector: 'app-payment',
  standalone: true,
  imports: [
    TableModule, TabViewModule
    , PanelModule, DropdownModule
    , InputTextModule, ButtonModule
    , PaymentCardComponent, CurrencyPipe
    , DatePipe, ToastModule
    , LabelWrapperComponent,
    InputNumberModule, UploadFileComponent,
    InputTextareaModule,
    MultiSelectModule,
    FormsModule,
    ReactiveFormsModule,
    CalendarModule,
    LoadingComponent],
  templateUrl: './payment.component.html',
  styleUrl: './payment.component.scss'
})
export class PaymentComponent implements OnInit {
  @ViewChild('fileUploadRef', { static: false }) fileUploadRef!: UploadFileComponent;

  private userService: UserService = inject(UserService);
  private paymentService: PaymentService = inject(PaymentService);
  private messageService: MessageService = inject(MessageService);

  private formBuilder: FormBuilder = inject(FormBuilder);
  formPaymentGroup!: FormGroup;

  typeOptions: CommonOption[] = [{
    label: 'Nạp tiền',
    value: paymentType.RECHARGE
  },
  {
    label: 'Rút tiền',
    value: paymentType.WITHDRAW
  }];

  statusOptions: CommonOption[] = [
    {
      label: 'Tất cả',
      value: 'All'
    },
    {
      label: 'Chờ đóng',
      value: 'PENDING'
    },
    {
      label: 'Đã đóng',
      value: 'DONE'
    },
    {
      label: 'Đóng trễ',
      value: 'LATE'
    }
  ];

  isAdmin = signal<boolean>(false);
  isSupperAdmin = signal<boolean>(false);

  rechargeHistories = signal<PaymentResponseValue[]>([]);
  withdrawHistories: PaymentResponseValue[] = [];
  currentDate = signal<Date>(new Date());
  userList = signal<CommonOption[]>([]);
  currentUser = signal<UserLoginResponse>(CURRENT_USER_INIT);

  keyword = signal<string>('');
  status: string = 'All';
  subject: Subject<string> = new Subject<string>();
  paymentItemSearch = signal<PaymentCard[]>([]);
  isLoafingSearch = signal<boolean>(false);
  paymentInfoDone = signal<PaymentCard[]>([]);
  isLoafingPaymentDone = signal<boolean>(false);

  paymentInfoWaitingOrLate = signal<PaymentCard[]>([]);
  isLoafingPaymentWaitingOrLate = signal<boolean>(false);
  sumAmountByMonth = signal<{isCurrentDate: boolean; month: number; amount: number}[]>([]);
  maxDate = new Date();

  getSumAmountByMonth() {
    this.paymentService.getSumAmountByMonth({year: new Date().getFullYear(), startMonth: 1, endMonth: new Date().getMonth() + 1}).subscribe((response)=>{
      if(response.statusCode !==200){
        return;
      }
      this.sumAmountByMonth.set(Object.entries(response.data).map(([key, value])=>{
        const month = key.split('_').length ? +key.split('_')[1] : new Date().getMonth()+1;
        if(month === new Date().getMonth()+1) {
          let sum = 0;
          Object.values(response.data).forEach(item=>{
            sum += (item.recharge - item.withdraw);
          });
          return {isCurrentDate: true, month: month, amount: sum};
        }
        return {isCurrentDate: false, month: month, amount: value.recharge - value.withdraw};
      }).reverse());
    });
  }

  getAllPaymentRecharge() {
    this.paymentService.getAllPaymentByType(transactionType.RECHARGE).subscribe(response=>{
      if(response.statusCode !== 200) {
        return;
      }
      this.rechargeHistories.set(response.data);
    })
  }
  ngOnInit(): void {
    this.handleSearch(this.keyword(), this.status);
    this.subject.pipe(debounceTime(300)).subscribe((value: string) => {
      this.handleSearch(value, this.status);
    });
    this.userService.currentUserLogin.subscribe(userInfo => {
      this.currentUser.set(userInfo);
    });
    this.formPaymentGroup = this.formBuilder.group({
      receivers: [[], ValidatorService.fieldRequired('Người nhận không được để trống.')],
      createdAt: [new Date()],
      title: ['', ValidatorService.fieldRequired('Tiêu đề không được để trống.')],
      description: ['', ValidatorService.fieldRequired('Mô tả không được để trống.')],
      amount: [0, ValidatorService.fieldRequired('Số tiền không được để trống.')],
      files: [[]],
      type: [paymentType.RECHARGE]
    });
    this.userService.currentUserLogin.subscribe((userInfo: UserLoginResponse) => {
      this.isAdmin.set(userInfo.role.includes(userRole.ADMIN));
      this.isSupperAdmin.set(userInfo.role.includes(userRole.SUPPER_ADMIN));
    });
    this.userService.getAllUser().subscribe((response) => {
      if (response.statusCode !== 200) {
        return;
      }
      this.userList.set(response.data.map((item) => ({ label: item.name, value: item.id })));
    });
    this.getSumAmountByMonth();
    this.getAllPaymentByIdUserWithStatusWaitingOrLate();
    this.getAllPaymentRecharge();
  }

  onSearchStatusChange(event: DropdownChangeEvent) {
    this.status = event.value;
    this.handleSearch(this.keyword(), event.value);
  }

  onSearchInputChange(event: Event) {
    this.subject.next((event as InputEvent).data || '');
  }

  handleSearch(keyword: string, status: string) {
    this.isLoafingSearch.set(true)
    status = status === 'All' ? '' : status;
    this.paymentService.getAllPayment(keyword, status).subscribe((response) => {
      this.isLoafingSearch.set(false);
      if (response.statusCode !== 200) {
        this.paymentItemSearch.set([]);
        return;
      }
      this.paymentItemSearch.set(response.data.filter(item=>item.user[0].id !== this.currentUser().id).map(item => ({
        createdAt: item.createdAt || '',
        id: item.id || '',
        userName: item?.user?.[0]?.name || '',
        total: +item.amount || 0,
        status: item.status || paymentStatus.WAITING,
        detail: [{
          name: item.title || '',
          amount: +item.amount || 0
        }]
      })));
    });
  }

  onCreatePayment() {
    this.formPaymentGroup.markAllAsTouched();
    if (this.formPaymentGroup.valid) {
      const body = {
        idUser: this.formPaymentGroup.value['receivers'] || [],
        amount: this.formPaymentGroup.value['amount'] || 0,
        createdAt: this.formPaymentGroup.value['createdAt'] || new Date(),
        title: this.formPaymentGroup.value['title'] || '',
        content: this.formPaymentGroup.value['description'] || '',
        files: this.formPaymentGroup.value['files'] || [],
        status: 'PENDING',
        type: this.formPaymentGroup.value['type'] || paymentType.RECHARGE,
        createdBy: this.currentUser().id
      };
      this.paymentService.createMultipleTransaction(body).subscribe((response) => {
        if (response.statusCode !== 200) {
          this.messageService.add({ severity: 'error', summary: 'Thông báo', detail: 'Có lỗi xảy ra trong quá trình tạo. Vui lòng tạo lại.' })
          return;
        }
        this.fileUploadRef.requestChangeStatusFile(() => {
          this.messageService.add({ severity: 'success', summary: 'Thông báo', detail: 'Bài viết được tạo thành công!' });
          this.formPaymentGroup.reset({
            receivers: '',
            title: '',
            createdAt: new Date(),
            description: '',
            amount: 0,
            files: 0,
            type: paymentType.RECHARGE
          });
          this.handleSearch(this.keyword(), this.status);
          this.getAllPaymentByIdUserWithStatusWaitingOrLate();
        });
      });
    }
  }

  getAllPaymentByIdUserWithStatusDone() {
    this.isLoafingPaymentDone.set(true)
    this.paymentService.getTransactionByIdUser(this.currentUser().id, paymentStatus.DONE, paymentType.RECHARGE).subscribe(response=>{
      this.isLoafingPaymentDone.set(false)
      if(response.statusCode !== 200) {
        return;
      }
      this.paymentInfoDone.set(response.data.map(item => ({
        createdAt: item.createdAt || '',
        id: item.id || '',
        userName: item?.idUser.name || '',
        total: +item.amount || 0,
        status: item.status || paymentStatus.DONE,
        detail: [{
          name: item.title || '',
          amount: +item.amount || 0
        }]
      })));
    })
  }

  getAllPaymentByIdUserWithStatusWaitingOrLate() {
    this.isLoafingPaymentWaitingOrLate.set(true)
    combineLatest([this.paymentService.getTransactionByIdUser(this.currentUser().id, paymentStatus.WAITING, paymentType.RECHARGE),
      this.paymentService.getTransactionByIdUser(this.currentUser().id, paymentStatus.LATE, paymentType.RECHARGE)
    ]).subscribe(([responseWaiting, responseLate])=>{
      this.isLoafingPaymentWaitingOrLate.set(false)
      if(responseWaiting.statusCode !== 200 || responseLate.statusCode !== 200) {
        return;
      }
      this.paymentInfoWaitingOrLate.set([...responseWaiting.data,...responseLate.data].map(item => ({
        createdAt: item.createdAt || '',
        id: item.id || '',
        userName: item?.idUser.name || '',
        total: +item.amount || 0,
        status: item.status || paymentStatus.WAITING,
        detail: [{
          name: item.title || '',
          amount: +item.amount || 0
        }]
      })));
    })
  }
  handleChangePaymentTab(event: TabViewChangeEvent) {
    if(event.index === 0) {
      this.getAllPaymentByIdUserWithStatusWaitingOrLate();
      return;
    }

    if(event.index === 1) {
      this.getAllPaymentByIdUserWithStatusDone();
      return;
    }
  }
}
